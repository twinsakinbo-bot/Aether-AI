import { createHash, randomBytes, timingSafeEqual } from 'crypto';
import { prisma } from '@/lib/db/prisma';

/**
 * Gateway API keys.
 *
 * The plaintext key exists for exactly one moment: the response to the create
 * call. What we persist is a SHA-256 digest, so a database dump cannot be
 * replayed against the gateway. The prefix is kept alongside it so the owner
 * can tell their keys apart in the dashboard without the dashboard ever
 * holding something usable.
 *
 * Aesthetically the keys look like this:
 *   aether_live_<24 bytes base64url>
 * with the first 12 characters of the secret also stored in clear so the UI
 * can render "aether_live_9f3a…".
 */

const KEY_PREFIX = 'aether_live_';
const SECRET_BYTES = 24;

export interface CreatedApiKey {
  id: string;
  name: string;
  /** The plaintext key. Returned once and never recoverable afterwards. */
  plaintext: string;
  keyPrefix: string;
  createdAt: Date;
}

function hashKey(plaintext: string): string {
  return createHash('sha256').update(plaintext).digest('hex');
}

/** Compares two hex digests without leaking their contents through timing. */
function safeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  try {
    return timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}

/**
 * Issues a new key for a user.
 *
 * The returned plaintext is the only copy that will ever exist outside the
 * caller's browser.
 */
export async function createApiKey(
  userId: string,
  name: string,
  planOverride?: string | null
): Promise<CreatedApiKey> {
  const secret = randomBytes(SECRET_BYTES).toString('base64url');
  const plaintext = `${KEY_PREFIX}${secret}`;

  const record = await prisma.apiKey.create({
    data: {
      userId,
      name: name.trim().slice(0, 80) || 'Default key',
      keyHash: hashKey(plaintext),
      keyPrefix: `${KEY_PREFIX}${secret.slice(0, 8)}`,
      planOverride: planOverride?.trim() || null,
    },
    select: { id: true, name: true, keyPrefix: true, createdAt: true },
  });

  return { ...record, plaintext };
}

export interface VerifiedApiKey {
  id: string;
  userId: string;
  name: string;
  planOverride: string | null;
  user: { id: string; email: string | null; name: string; plan: string; role: string };
}

/**
 * Resolves a bearer token to a live key.
 *
 * Returns null for anything that is not an active key belonging to a real
 * user. Revoked keys are rejected even though their hash is still on file, so
 * a revocation takes effect immediately.
 */
export async function verifyApiKey(plaintext: string): Promise<VerifiedApiKey | null> {
  if (!plaintext || !plaintext.startsWith(KEY_PREFIX)) return null;

  const digest = hashKey(plaintext);

  const record = await prisma.apiKey.findUnique({
    where: { keyHash: digest },
    include: {
      user: {
        select: { id: true, email: true, name: true, plan: true, role: true },
      },
    },
  });

  if (!record) return null;
  if (record.revokedAt) return null;
  if (!record.user) return null;

  // Defence in depth. The lookup already matched the digest, but if a row was
  // written with a mismatched hash we refuse rather than trust the row.
  if (!safeEqualHex(record.keyHash, digest)) return null;

  return {
    id: record.id,
    userId: record.userId,
    name: record.name,
    planOverride: record.planOverride,
    user: record.user,
  };
}

/** Stamps the key's last-used time. Failures here must not fail the request. */
export async function touchApiKey(id: string): Promise<void> {
  try {
    await prisma.apiKey.update({ where: { id }, data: { lastUsedAt: new Date() } });
  } catch {
    // Non-critical.
  }
}

/** Revokes a key. The row is kept so the dashboard can show what was revoked. */
export async function revokeApiKey(userId: string, id: string): Promise<boolean> {
  try {
    const result = await prisma.apiKey.updateMany({
      where: { id, userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return result.count > 0;
  } catch {
    return false;
  }
}

/** A user's keys, newest first. Plaintext is never included. */
export async function listApiKeys(userId: string) {
  return prisma.apiKey.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      name: true,
      keyPrefix: true,
      planOverride: true,
      lastUsedAt: true,
      revokedAt: true,
      createdAt: true,
      _count: { select: { requests: true } },
    },
  });
}
