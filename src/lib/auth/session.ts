import { createHmac, createHash, timingSafeEqual, createPublicKey, verify as verifySignature } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { effectivePlanFor } from '@/lib/billing/plans';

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
async function verifyViaAuthServer(
  token: string
): Promise<{ claims: VerifiedClaims | null; cacheable: boolean }> {
  const base = supabaseAuthBase();
  if (!base) return { claims: null, cacheable: false };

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

    // Only definitive auth rejections (401/403) should be cached as negative.
    // Transient 5xx/429 responses must never lock out valid users.
    if (!res.ok) {
      return { claims: null, cacheable: res.status === 401 || res.status === 403 };
    }

    const parts = token.split('.');
    if (parts.length !== 3) return { claims: null, cacheable: true };

    let payload: VerifiedClaims;
    try {
      payload = JSON.parse(base64UrlToBuffer(parts[1]).toString('utf8'));
    } catch {
      return { claims: null, cacheable: true };
    }

    if (!payload.sub) return { claims: null, cacheable: true };
    if (typeof payload.exp === 'number' && payload.exp * 1000 <= Date.now()) {
      return { claims: null, cacheable: true };
    }

    return { claims: payload, cacheable: true };
  } catch {
    return { claims: null, cacheable: false };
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

async function verifyTokenDetailed(
  token: string
): Promise<{ claims: VerifiedClaims | null; rejectReason: RejectReason | null; alg: string | null }> {
  const local = await verifySupabaseTokenInternal(token);
  if (local.claims) return local;

  const key = createHash('sha256').update(token).digest('hex');
  const cached = authServerVerdicts.get(key);
  if (cached && Date.now() - cached.at < AUTH_SERVER_CACHE_TTL_MS) {
    if (cached.claims && typeof cached.claims.exp === 'number' && cached.claims.exp * 1000 <= Date.now()) {
      authServerVerdicts.delete(key);
      return { claims: null, rejectReason: 'expired', alg: local.alg };
    }
    return {
      claims: cached.claims,
      rejectReason: cached.claims ? null : local.rejectReason,
      alg: local.alg,
    };
  }

  const remote = await verifyViaAuthServer(token);

  if (remote.cacheable) {
    if (authServerVerdicts.size >= AUTH_SERVER_CACHE_MAX) {
      const oldest = [...authServerVerdicts.entries()].sort(
        (a, b) => a[1].at - b[1].at
      )[0];
      if (oldest) authServerVerdicts.delete(oldest[0]);
    }
    authServerVerdicts.set(key, { at: Date.now(), claims: remote.claims });
  }

  return {
    claims: remote.claims,
    rejectReason: remote.claims ? null : local.rejectReason,
    alg: local.alg,
  };
}

function base64UrlToBuffer(input: string): Buffer {
  return Buffer.from(input.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
}

function verifyJwtSignature(token: string, jwk: Jwk, alg: string): boolean {
  try {
    const key = createPublicKey({ key: jwk as never, format: 'jwk' });
    const [headerB64, payloadB64, signatureB64] = token.split('.');
    if (!headerB64 || !payloadB64 || !signatureB64) return false;
    const signingInput = Buffer.from(`${headerB64}.${payloadB64}`);
    const signature = base64UrlToBuffer(signatureB64);

    if (jwk.kty === 'RSA' && (alg === 'RS256' || alg === 'RS384' || alg === 'RS512')) {
      const digest =
        alg === 'RS384' ? 'RSA-SHA384' : alg === 'RS512' ? 'RSA-SHA512' : 'RSA-SHA256';
      return verifySignature(digest, signingInput, key, signature);
    }
    if (jwk.kty === 'EC' && (alg === 'ES256' || alg === 'ES384' || alg === 'ES512')) {
      const expectedCrv =
        alg === 'ES384' ? 'P-384' : alg === 'ES512' ? 'P-521' : 'P-256';
      if (jwk.crv && jwk.crv !== expectedCrv) return false;
      const digest = alg === 'ES384' ? 'sha384' : alg === 'ES512' ? 'sha512' : 'sha256';
      return verifySignature(
        digest,
        signingInput,
        { key, dsaEncoding: 'ieee-p1363' },
        signature
      );
    }
    return false;
  } catch {
    return false;
  }
}

export interface VerifiedClaims {
  sub: string;
  exp: number;
  nbf?: number;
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

/** The reason the most recent verification failed, for diagnostics. */
export function lastReject(): RejectReason | null {
  return lastRejectReason;
}

async function verifySupabaseTokenInternal(
  token: string
): Promise<{ claims: VerifiedClaims | null; rejectReason: RejectReason | null; alg: string | null }> {
  const reject = (reason: RejectReason, alg: string | null = null) => {
    lastRejectReason = reason;
    return { claims: null, rejectReason: reason, alg };
  };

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

  if (alg === 'HS256') {
    const claims = verifyWithSharedSecret(token, headerB64, payloadB64, signatureB64);
    if (!claims) return reject('signature-mismatch', alg);
    lastRejectReason = null;
    return { claims, rejectReason: null, alg };
  }

  // Reject anything that is not an allowed asymmetric algorithm — prevents `none`
  // and HMAC confusion attacks against public keys. Asymmetric tokens never
  // fall back to HS256.
  if (!['RS256', 'RS384', 'RS512', 'ES256', 'ES384', 'ES512'].includes(alg)) {
    return reject('unsupported-algorithm', alg);
  }

  const keys = await getJwks();
  if (keys.length === 0) {
    console.warn('[Auth] The JWKS returned no keys for the auth server.');
    return reject('no-jwks-keys', alg);
  }

  const verified = keys.some((k) => verifyJwtSignature(token, k, alg));
  if (!verified) {
    return reject('signature-mismatch', alg);
  }

  let payload: VerifiedClaims;
  try {
    payload = JSON.parse(base64UrlToBuffer(payloadB64).toString('utf8'));
  } catch {
    return reject('unreadable-payload', alg);
  }

  if (!payload.sub) return reject('no-subject', alg);
  if (typeof payload.exp !== 'number') return reject('no-subject', alg);
  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.exp <= nowSec) return reject('expired', alg);
  if (typeof payload.nbf === 'number' && payload.nbf > nowSec + 60) return reject('expired', alg);

  lastRejectReason = null;
  return { claims: payload, rejectReason: null, alg };
}

/**
 * Verifies a Supabase access token.
 *
 * Supports both asymmetric JWKS signing (RS256/384/512, ES256/384/512) and
 * symmetric shared-secret HS256 (`SUPABASE_JWT_SECRET`) without ever allowing
 * algorithm confusion across the two schemes.
 */
export async function verifySupabaseToken(token: string): Promise<VerifiedClaims | null> {
  const result = await verifySupabaseTokenInternal(token);
  return result.claims;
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

  const nowSec = Math.floor(Date.now() / 1000);
  if (!payload.sub || typeof payload.exp !== 'number') return null;
  if (payload.exp <= nowSec) return null;
  if (typeof payload.nbf === 'number' && payload.nbf > nowSec + 60) return null;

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
    const { claims, rejectReason, alg } = await verifyTokenDetailed(match[1]);
    if (claims) {
      const verifiedEmail = claims.email ? claims.email.trim().toLowerCase() : null;
      try {
        // The DB is the source of truth for plan — never the token payload.
        const user = await prisma.user.findUnique({
          where: { id: claims.sub },
          select: { plan: true, planCurrentPeriodEnd: true, email: true },
        });
        return {
          userId: claims.sub,
          plan: effectivePlanFor(user?.plan, user?.planCurrentPeriodEnd),
          isGuest: false,
          guestId: null,
          // Prefer verified JWT email over mutable DB email.
          email: verifiedEmail ?? user?.email?.trim().toLowerCase() ?? null,
        };
      } catch {
        return {
          userId: claims.sub,
          plan: 'free',
          isGuest: false,
          guestId: null,
          email: verifiedEmail,
        };
      }
    }

    console.warn(
      `[Auth] A bearer token was rejected: ${rejectReason ?? 'unknown'} (alg ${alg ?? 'unknown'}).`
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
