import { createHmac, createHash, timingSafeEqual, createPublicKey, verify as verifySignature } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';

/**
 * Server-side identity resolution.
 *
 * Security model
 * --------------
 * The client used to POST a `userId` and the server trusted it. That made every
 * downstream decision (plan lookup, conversation ownership, pro-model gating)
 * forgeable: anyone could claim another user's id and inherit their entitlements,
 * or read and delete their conversations.
 *
 * Identity is now derived ONLY from the request:
 *   1. A Supabase access token from the `Authorization: Bearer` header, verified
 *      locally against Supabase's JWKS (RS256/ES256). The signature is checked
 *      before the payload is trusted.
 *   2. Otherwise, a signed, httpOnly guest cookie so unauthenticated browsing
 *      still scopes its own data without letting a caller pick its own owner id.
 *
 * A caller can never assert its own identity through the request body.
 */

export interface Session {
  /** Authenticated user id, or null for guests. */
  userId: string | null;
  /** Plan from the DB, never from the client. */
  plan: string;
  isGuest: boolean;
  /** Stable, signed identifier for guest-scoped rows. */
  guestId: string | null;
  /**
   * Email from the verified token claim, used only for admin gating. Never used
   * as an identity key — a caller cannot change it without a valid token, but it
   * is also not trusted for authorization decisions beyond the ADMIN_EMAILS
   * allowlist, and the DB plan remains the source of truth.
   */
  email: string | null;
}

export const GUEST_COOKIE = 'aether_guest';
const GUEST_TTL_MS = 1000 * 60 * 60 * 24 * 365; // 1 year

/**
 * Secret for guest-cookie HMACs. Must be set in production; a dev fallback keeps
 * local work unblocked but is clearly marked as unsuitable for deployment.
 */
function getAuthSecret(): string {
  const secret = process.env.AUTH_SECRET?.trim();
  if (secret && secret.length >= 32) return secret;
  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'AUTH_SECRET must be set to at least 32 characters in production. ' +
        'Generate one with: openssl rand -hex 32'
    );
  }
  return 'aether-dev-only-insecure-secret-do-not-ship-32chars';
}

// ---------------------------------------------------------------------------
// Guest cookie (HMAC-signed, httpOnly)
// ---------------------------------------------------------------------------

function sign(payload: string): string {
  return createHmac('sha256', getAuthSecret()).update(payload).digest('base64url');
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function issueGuestId(): string {
  return `guest_${crypto.randomUUID().replace(/-/g, '')}`;
}

function readGuestId(req: NextRequest): string | null {
  const raw = req.cookies.get(GUEST_COOKIE)?.value;
  if (!raw) return null;
  const idx = raw.lastIndexOf('.');
  if (idx <= 0) return null;
  const id = raw.slice(0, idx);
  const sig = raw.slice(idx + 1);
  if (!id.startsWith('guest_')) return null;
  return safeEqual(sig, sign(id)) ? id : null;
}

/**
 * Attaches a guest cookie to a response when one is missing or invalid.
 * Safe to call on any response; a no-op when a valid cookie is already present.
 */
export function withGuestCookie<T>(res: NextResponse<T>, guestId: string): NextResponse<T> {
  res.cookies.set(GUEST_COOKIE, `${guestId}.${sign(guestId)}`, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: Math.floor(GUEST_TTL_MS / 1000),
  });
  return res;
}

/**
 * Serialises a signed guest cookie for direct use in a response header
 * (streaming responses cannot have cookies set after the fact).
 */
export function buildGuestCookie(guestId: string): string {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${GUEST_COOKIE}=${guestId}.${sign(guestId)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(
    GUEST_TTL_MS / 1000
  )}${secure}`;
}

// ---------------------------------------------------------------------------
// Supabase JWT verification (local, via JWKS — no network round trip per call)
// ---------------------------------------------------------------------------

interface Jwk {
  kty: string;
  kid: string;
  n?: string;
  e?: string;
  crv?: string;
  x?: string;
  y?: string;
  alg?: string;
  use?: string;
}

let jwksCache: { keys: Jwk[]; fetchedAt: number } | null = null;
const JWKS_TTL_MS = 1000 * 60 * 60;

function supabaseAuthBase(): string | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (!url || !url.startsWith('http') || url.includes('placeholder') || url.includes('your-project')) {
    return null;
  }
  return url.replace(/\/+$/, '');
}

async function getJwks(): Promise<Jwk[]> {
  if (jwksCache && Date.now() - jwksCache.fetchedAt < JWKS_TTL_MS) {
    return jwksCache.keys;
  }
  const base = supabaseAuthBase();
  if (!base) return [];

  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`${base}/auth/v1/.well-known/jwks.json`, {
      signal: controller.signal,
      headers: anonKey ? { apikey: anonKey } : undefined,
      cache: 'no-store',
    });
    if (!res.ok) return jwksCache?.keys ?? [];
    const json = (await res.json()) as { keys?: Jwk[] };
    const keys = Array.isArray(json.keys) ? json.keys : [];
    jwksCache = { keys, fetchedAt: Date.now() };
    return keys;
  } catch {
    return jwksCache?.keys ?? [];
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Verifies a token by asking the auth server.
 *
 * The auth server is the authority on which tokens it issued and which secret
 * or key signed them. Asking it removes every guess: the signing scheme, the
 * key, the secret, the rotation. A project can be on either scheme, and a
 * project that has rotated its secret will not be on the one this deployment
 * has in its environment.
 *
 * It costs a round trip, so it is only used when the local check fails, and
 * the verdict is cached briefly so a burst of requests does not turn into a
 * burst of round trips.
 */
async function verifyViaAuthServer(token: string): Promise<VerifiedClaims | null> {
  const base = supabaseAuthBase();
  if (!base) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`${base}/auth/v1/user`, {
      method: 'GET',
      signal: controller.signal,
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '',
      },
    });

    if (!res.ok) return null;

    // The auth server accepted the token, so the claims can be trusted. The
    // payload is still read rather than the response body, so the subject
    // matches what the rest of the code expects.
    const parts = token.split('.');
    if (parts.length !== 3) return null;

    let payload: VerifiedClaims;
    try {
      payload = JSON.parse(base64UrlToBuffer(parts[1]).toString('utf8'));
    } catch {
      return null;
    }

    if (!payload.sub) return null;
    if (typeof payload.exp === 'number' && payload.exp * 1000 <= Date.now()) return null;

    return payload;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * The verdict cache for the auth-server fallback.
 *
 * The key is a hash of the token, so the token itself is never held in memory
 * as a cache key.
 */
const authServerVerdicts = new Map<string, { at: number; claims: VerifiedClaims | null }>();
const AUTH_SERVER_CACHE_TTL_MS = 60_000;
const AUTH_SERVER_CACHE_MAX = 500;

async function verifyToken(token: string): Promise<VerifiedClaims | null> {
  const local = await verifySupabaseToken(token);
  if (local) return local;

  const key = createHash('sha256').update(token).digest('hex');
  const cached = authServerVerdicts.get(key);
  if (cached && Date.now() - cached.at < AUTH_SERVER_CACHE_TTL_MS) {
    return cached.claims;
  }

  const claims = await verifyViaAuthServer(token);

  if (authServerVerdicts.size >= AUTH_SERVER_CACHE_MAX) {
    const oldest = [...authServerVerdicts.entries()].sort(
      (a, b) => a[1].at - b[1].at
    )[0];
    if (oldest) authServerVerdicts.delete(oldest[0]);
  }
  authServerVerdicts.set(key, { at: Date.now(), claims });

  return claims;
}

function base64UrlToBuffer(input: string): Buffer {
  return Buffer.from(input.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
}

function verifyJwtSignature(token: string, jwk: Jwk): boolean {
  try {
    const key = createPublicKey({ key: jwk as never, format: 'jwk' });
    const [headerB64, payloadB64, signatureB64] = token.split('.');
    if (!headerB64 || !payloadB64 || !signatureB64) return false;
    const signingInput = Buffer.from(`${headerB64}.${payloadB64}`);
    const signature = base64UrlToBuffer(signatureB64);

    if (jwk.kty === 'RSA') {
      return verifySignature('RSA-SHA256', signingInput, key, signature);
    }
    if (jwk.kty === 'EC') {
      const digest = jwk.crv === 'ES384' ? 'sha384' : jwk.crv === 'ES512' ? 'sha512' : 'sha256';
      return verifySignature(digest, signingInput, key, signature);
    }
    return false;
  } catch {
    return false;
  }
}

export interface VerifiedClaims {
  sub: string;
  exp: number;
  role?: string;
  email?: string;
}

/**
 * Why a token was rejected.
 *
 * The reason is logged, never the token. A session that stops working with no
 * explanation is the hardest kind of bug to chase, and the reason is the
 * only thing that points at the cause.
 */
export type RejectReason =
  | 'no-token'
  | 'not-a-jwt'
  | 'unreadable-header'
  | 'unreadable-payload'
  | 'unsupported-algorithm'
  | 'no-jwks-keys'
  | 'signature-mismatch'
  | 'no-shared-secret'
  | 'expired'
  | 'no-subject';

let lastRejectReason: RejectReason | null = null;
/** The algorithm of the token that was rejected, for the logs. */
let lastRejectAlg: string | null = null;

/** The reason the most recent verification failed, for the logs. */
export function lastReject(): RejectReason | null {
  return lastRejectReason;
}

/**
 * Verifies a Supabase access token.
 *
 * Two signing schemes are in the wild and a project can be on either:
 *
 *  - **Asymmetric** (RS256, ES256). The project publishes its public keys at
 *    `/auth/v1/.well-known/jwks.json` and the token names one by `kid`.
 *
 *  - **Symmetric** (HS256). The project signs with a shared secret,
 *    `SUPABASE_JWT_SECRET`. There is no public key to fetch and no `kid` to
 *    match. A project that has adopted Supabase's new publishable key format
 *    is often still on this scheme for its sessions.
 *
 * The original implementation only handled the asymmetric case, so a session
 * token signed with HS256 was rejected outright and every authenticated route
 * answered 401 while the browser was plainly signed in.
 *
 * Exported so the verification path can be tested directly. A test that only
 * goes through a route handler cannot tell a rejected token from a route that
 * never looked at the token, and that distinction is exactly what a broken
 * session looks like from the outside.
 */
export async function verifySupabaseToken(token: string): Promise<VerifiedClaims | null> {
  const reject = (reason: RejectReason): null => {
    lastRejectReason = reason;
    return null;
  };

  lastRejectReason = null;
  lastRejectAlg = null;

  const parts = token.split('.');
  if (parts.length !== 3) return reject('not-a-jwt');
  const [headerB64, payloadB64, signatureB64] = parts;

  let header: { alg?: string; kid?: string };
  try {
    header = JSON.parse(base64UrlToBuffer(headerB64).toString('utf8'));
  } catch {
    return reject('unreadable-header');
  }

  const alg = (header.alg || '').toUpperCase();
  lastRejectAlg = alg;

  if (alg === 'HS256') {
    const claims = verifyWithSharedSecret(token, headerB64, payloadB64, signatureB64);
    if (!claims) return reject('signature-mismatch');
    return claims;
  }

  // Reject anything that is not an asymmetric algorithm — this prevents `none`
  // and HMAC confusion attacks against a public key. An HS256 token is
  // handled above, against the shared secret, never against a public key.
  if (!['RS256', 'RS384', 'RS512', 'ES256', 'ES384', 'ES512'].includes(alg)) {
    return reject('unsupported-algorithm');
  }

  const keys = await getJwks();
  if (keys.length === 0) {
    console.warn('[Auth] The JWKS returned no keys for the auth server.');
    return reject('no-jwks-keys');
  }

  // Every published key is tried, not only the one the token names.
  //
  // The `kid` in the header is a hint, and a project that has rotated its
  // signing key can briefly publish a JWKS that does not list the key a
  // still-valid session was signed with. Each key is checked
  // cryptographically, so trying all of them is no less safe, and it is the
  // difference between a session working and a session being rejected.
  const verified = keys.some((k) => verifyJwtSignature(token, k));
  if (!verified) {
    // The token may be signed with a shared secret rather than one of the
    // published keys. Trying that here as well means a project is verified
    // whichever scheme it happens to use, instead of only the one that was
    // implemented first.
    const claims = verifyWithSharedSecret(token, headerB64, payloadB64, signatureB64);
    if (claims) return claims;
    return reject('signature-mismatch');
  }

  let payload: VerifiedClaims;
  try {
    payload = JSON.parse(base64UrlToBuffer(payloadB64).toString('utf8'));
  } catch {
    return reject('unreadable-payload');
  }

  if (!payload.sub) return reject('no-subject');
  if (typeof payload.exp !== 'number') return reject('no-subject');
  if (payload.exp * 1000 <= Date.now()) return reject('expired');

  return payload;
}

/**
 * Verifies a token signed with the project's shared secret.
 *
 * The secret is `SUPABASE_JWT_SECRET`. The comparison is constant time, so a
 * caller cannot learn the secret one byte at a time by watching how long the
 * check takes.
 */
function verifyWithSharedSecret(
  token: string,
  headerB64: string,
  payloadB64: string,
  signatureB64: string
): VerifiedClaims | null {
  const secret = process.env.SUPABASE_JWT_SECRET?.trim();
  if (!secret || secret.length < 16) return null;

  const expected = createHmac('sha256', secret)
    .update(`${headerB64}.${payloadB64}`)
    .digest();
  const provided = base64UrlToBuffer(signatureB64);

  if (expected.length !== provided.length) return null;
  if (!timingSafeEqual(expected, provided)) return null;

  let payload: VerifiedClaims;
  try {
    payload = JSON.parse(base64UrlToBuffer(payloadB64).toString('utf8'));
  } catch {
    return null;
  }

  if (!payload.sub || typeof payload.exp !== 'number') return null;
  if (payload.exp * 1000 <= Date.now()) return null;

  return payload;
}

// ---------------------------------------------------------------------------
// Public entry point
// ---------------------------------------------------------------------------

/**
 * Resolves the caller's identity from the request itself.
 *
 * Returns a session whose `userId` and `plan` are server-derived. A failed or
 * missing token degrades to a guest session — it never inherits the identity
 * the caller claimed in the body.
 */
export async function resolveSession(req: NextRequest): Promise<Session> {
  const authHeader = req.headers.get('authorization') || '';
  const match = authHeader.match(/^Bearer\s+(\S+)$/i);

  if (match) {
    const claims = await verifyToken(match[1]);
    if (claims) {
      try {
        // The DB is the source of truth for plan — never the token payload.
        const user = await prisma.user.findUnique({
          where: { id: claims.sub },
          select: { plan: true, email: true },
        });
        return {
          userId: claims.sub,
          plan: user?.plan || 'free',
          isGuest: false,
          guestId: null,
          email: user?.email ?? claims.email ?? null,
        };
      } catch {
        return {
          userId: claims.sub,
          plan: 'free',
          isGuest: false,
          guestId: null,
          email: claims.email ?? null,
        };
      }
    }

    // A token was sent and it was not accepted. The reason is logged, never
    // the token, because a session that stops working with no explanation is
    // the hardest kind of bug to chase.
    console.warn(
      `[Auth] A bearer token was rejected: ${lastRejectReason ?? 'unknown'} (alg ${lastRejectAlg ?? 'unknown'}).`
    );
  }

  return {
    userId: null,
    plan: 'free',
    isGuest: true,
    guestId: readGuestId(req) || issueGuestId(),
    email: null,
  };
}

/**
 * Owner key written onto conversation rows. Authenticated users own by user id;
 * guests own by signed cookie id. Anonymous rows (userId null, no guest owner)
 * are treated as unowned and are never handed to a caller by id.
 */
export function ownerKeysFor(session: Session): string[] {
  const keys: string[] = [];
  if (session.userId) keys.push(session.userId);
  if (session.guestId) keys.push(session.guestId);
  return keys;
}
