import { createHash, randomBytes, timingSafeEqual } from 'crypto';
import { prisma } from '@/lib/db/prisma';
import { effectivePlanFor } from '@/lib/billing/plans';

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
export const MAX_KEY_BUDGET_TOKENS = 1_000_000_000;

export interface CreatedApiKey {
  id: string;
  name: string;
  /** The plaintext key. Returned once and never recoverable afterwards. */
  plaintext: string;
  keyPrefix: string;
  planOverride?: string | null;
  createdAt: Date;
}

export interface KeyPlanDetails {
  planSlug: string | null;
  budgetTokens: number | null;
}

/**
 * Parses stored planOverride into plan slug and monthly token budget (if configured).
 * Formats supported:
 *   "budget:5000000"
 *   "pro:budget:5000000"
 *   "starter"
 */
export function parsePlanOverride(raw: string | null | undefined): KeyPlanDetails {
  if (!raw) return { planSlug: null, budgetTokens: null };
  const str = raw.trim();
  const bareBudget = str.match(/^budget:(\d+)$/);
  if (bareBudget) {
    const num = Number.parseInt(bareBudget[1], 10);
    return {
      planSlug: null,
      budgetTokens: Number.isSafeInteger(num) && num > 0 ? num : null,
    };
  }
  const match = str.match(/^(.*?):budget:(\d+)$/);
  if (match) {
    const num = Number.parseInt(match[2], 10);
    return {
      planSlug: match[1] || null,
      budgetTokens: Number.isSafeInteger(num) && num > 0 ? num : null,
    };
  }
  return { planSlug: str, budgetTokens: null };
}

export function formatPlanOverride(plan?: string | null, budgetTokens?: number | null): string | null {
  const p = plan?.trim() || null;
  const b =
    typeof budgetTokens === 'number' &&
    Number.isFinite(budgetTokens) &&
    budgetTokens >= 1
      ? Math.min(MAX_KEY_BUDGET_TOKENS, Math.floor(budgetTokens))
      : null;
  if (!p && !b) return null;
  if (!p && b) return `budget:${b}`;
  if (p && !b) return p;
  return `${p}:budget:${b}`;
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
  planOverride?: string | null,
  budgetTokens?: number | null
): Promise<CreatedApiKey> {
  const secret = randomBytes(SECRET_BYTES).toString('base64url');
  const plaintext = `${KEY_PREFIX}${secret}`;

  let finalOverride = planOverride?.trim() || null;
  if (budgetTokens !== undefined && budgetTokens !== null) {
    if (!Number.isFinite(budgetTokens) || budgetTokens < 1 || budgetTokens > MAX_KEY_BUDGET_TOKENS) {
      throw new Error(`Monthly budget must be between 1 and ${MAX_KEY_BUDGET_TOKENS.toLocaleString('en-US')} tokens.`);
    }
    finalOverride = formatPlanOverride(finalOverride, Math.floor(budgetTokens));
  }

  const record = await prisma.apiKey.create({
    data: {
      userId,
      name: name.trim().slice(0, 80) || 'Default key',
      keyHash: hashKey(plaintext),
      keyPrefix: `${KEY_PREFIX}${secret.slice(0, 8)}`,
      planOverride: finalOverride,
    },
    select: { id: true, name: true, keyPrefix: true, planOverride: true, createdAt: true },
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
        select: { id: true, email: true, name: true, plan: true, planCurrentPeriodEnd: true, role: true },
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
    user: {
      id: record.user.id,
      email: record.user.email,
      name: record.user.name,
      plan: effectivePlanFor(record.user.plan, record.user.planCurrentPeriodEnd),
      role: record.user.role,
    },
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

/** Updates the optional monthly token cap for an active key, preserving any plan slug. */
export async function updateApiKeyBudget(
  userId: string,
  id: string,
  budgetTokens: number | null
) {
  const existing = await prisma.apiKey.findFirst({
    where: { id, userId, revokedAt: null },
    select: { id: true, planOverride: true },
  });
  if (!existing) return null;

  const { planSlug } = parsePlanOverride(existing.planOverride);
  const normalizedBudget =
    budgetTokens && Number.isFinite(budgetTokens) && budgetTokens > 0
      ? Math.floor(budgetTokens)
      : null;
  const nextOverride = formatPlanOverride(planSlug, normalizedBudget);

  return prisma.apiKey.update({
    where: { id: existing.id },
    data: { planOverride: nextOverride },
    select: {
      id: true,
      name: true,
      keyPrefix: true,
      planOverride: true,
      lastUsedAt: true,
      revokedAt: true,
      createdAt: true,
    },
  });
}

/** A user's keys, newest first, annotated with current-month token usage. Plaintext is never included. */
export async function listApiKeys(userId: string) {
  const keys = await prisma.apiKey.findMany({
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

  if (keys.length === 0) return [];

  const monthlyTokensByKey = new Map<string, number>();
  try {
    const now = new Date();
    const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const aggregates = await prisma.gatewayRequest.groupBy({
      by: ['apiKeyId'],
      where: {
        userId,
        apiKeyId: { in: keys.map((k) => k.id) },
        createdAt: { gte: startOfMonth },
      },
      _sum: { totalTokens: true },
    });

    for (const row of aggregates) {
      if (row.apiKeyId) {
        monthlyTokensByKey.set(row.apiKeyId, row._sum?.totalTokens ?? 0);
      }
    }
  } catch {
    // Non-fatal: dashboard key listing falls back to 0 monthly tokens if aggregate fails.
  }

  return keys.map((key) => ({
    ...key,
    monthlyTokensUsed: monthlyTokensByKey.get(key.id) ?? 0,
  }));
}
