import { prisma } from '@/lib/db/prisma';
import { PLANS, resolvePlanId } from '@/lib/billing/plans';

/**
 * Gateway usage accounting.
 *
 * Every request that reaches a provider is written to `GatewayRequest` with
 * the token counts the provider reported. The monthly allowance is then the
 * sum over the current calendar month, which is what the plan's token ceiling
 * is checked against.
 *
 * The free plan ships with one million tokens a month. That is a real budget,
 * so it is enforced before the request is sent, not after. A request that
 * would push the caller past the ceiling is refused with a 402 and the
 * remaining balance, so a client can back off rather than guess.
 */

export interface GatewayQuota {
  planSlug: string;
  monthlyTokens: number;
  usedTokens: number;
  remainingTokens: number;
  /**
   * How many calls were made this period. A statistic rather than a limit:
   * the only thing a plan caps is tokens.
   */
  usedRequests: number;
  periodStart: string;
  periodEnd: string;
}

/** First day of the current UTC month, as YYYY-MM-DD. */
export function monthStart(now: Date = new Date()): string {
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-01`;
}

/** First day of next month, as YYYY-MM-DD. */
export function nextMonthStart(now: Date = new Date()): string {
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return next.toISOString().slice(0, 10);
}

/**
 * Plan ceilings.
 *
 * The catalogue in `lib/billing/plans.ts` is the source of truth, so the
 * price on the site and the ceiling that is enforced cannot drift apart. The
 * database can override a ceiling, which is what lets an operator change an
 * allowance without a redeploy.
 *
 * A plan caps tokens and nothing else. A second limit on the number of calls
 * would be arbitrary, because a call can be one token or a million, and it
 * would punish a caller who sends many small requests over one that sends
 * few large ones.
 */
export const DEFAULT_PLAN_LIMITS: Record<string, { tokens: number }> = Object.fromEntries(
  PLANS.map((plan) => [plan.id, { tokens: plan.monthlyTokens }])
);

/**
 * Plans that may call models which cost money.
 *
 * The free plan gets the free models. Without this a free account could
 * point a paid model at its million tokens and spend the operator's money,
 * and the free tier would stop being a free tier.
 */
const PLANS_WITH_PAID_MODELS = new Set(
  PLANS.filter((plan) => plan.reachesPaidModels).map((plan) => plan.id)
);

/** True when the plan may call a model that is not free. */
export function planCanUsePaidModels(planSlug: string): boolean {
  return PLANS_WITH_PAID_MODELS.has(resolvePlanId(planSlug));
}

async function limitsFor(planSlug: string): Promise<{ tokens: number }> {
  const slug = resolvePlanId(planSlug);
  try {
    const plan = await prisma.plan.findUnique({
      where: { slug },
      select: { monthlyTokens: true },
    });
    if (plan) return { tokens: plan.monthlyTokens };
  } catch {
    // Fall through to the defaults.
  }
  return DEFAULT_PLAN_LIMITS[slug] ?? DEFAULT_PLAN_LIMITS.free;
}

/** Current usage and remaining allowance for a user on a plan. */
export async function getQuota(userId: string, planSlug: string): Promise<GatewayQuota> {
  const limits = await limitsFor(planSlug);
  const start = monthStart();
  const end = nextMonthStart();

  let usedTokens = 0;
  let usedRequests = 0;

  try {
    const agg = await prisma.gatewayRequest.aggregate({
      where: { userId, createdAt: { gte: new Date(`${start}T00:00:00.000Z`) } },
      _sum: { totalTokens: true },
      _count: { _all: true },
    });
    usedTokens = agg._sum.totalTokens ?? 0;
    usedRequests = agg._count._all;
  } catch {
    // Fail open on a read error. Blocking every paying user because the
    // analytics query failed is worse than briefly overshooting.
  }

  return {
    planSlug: resolvePlanId(planSlug),
    monthlyTokens: limits.tokens,
    usedTokens,
    usedRequests,
    remainingTokens: Math.max(0, limits.tokens - usedTokens),
    periodStart: start,
    periodEnd: end,
  };
}

/**
 * Checks whether a user may spend roughly `estimatedTokens` more tokens.
 *
 * The estimate is deliberately generous. A request that is allowed through and
 * then costs slightly more is fine; a request that was going to be refused
 * should be refused up front.
 */
export async function checkQuota(
  userId: string,
  planSlug: string,
  estimatedTokens: number
): Promise<{ allowed: boolean; quota: GatewayQuota }> {
  const quota = await getQuota(userId, planSlug);
  // Tokens are the only limit. The number of calls is a statistic, not a
  // ceiling, so a caller who sends many small requests is not punished.
  const allowed = quota.remainingTokens >= estimatedTokens;
  return { allowed, quota };
}

export interface RequestLogInput {
  userId?: string | null;
  apiKeyId?: string | null;
  modelSlug: string;
  provider: string;
  upstreamModel: string;
  status: 'SUCCESS' | 'FAILURE';
  statusCode?: number;
  latencyMs?: number;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  fallbackTriggered?: boolean;
  errorMessage?: string;
  endpoint?: string;
}

/** Writes one request row. Failures here must never fail the request. */
export async function recordRequest(input: RequestLogInput): Promise<void> {
  try {
    await prisma.gatewayRequest.create({
      data: {
        userId: input.userId || null,
        apiKeyId: input.apiKeyId || null,
        modelSlug: input.modelSlug,
        provider: input.provider,
        upstreamModel: input.upstreamModel,
        status: input.status,
        statusCode: input.statusCode ?? null,
        latencyMs: input.latencyMs ?? 0,
        inputTokens: input.inputTokens ?? 0,
        outputTokens: input.outputTokens ?? 0,
        totalTokens: input.totalTokens ?? 0,
        fallbackTriggered: input.fallbackTriggered ?? false,
        errorMessage: input.errorMessage?.slice(0, 500) ?? null,
        endpoint: input.endpoint ?? null,
      },
    });
  } catch (err: unknown) {
    console.warn('[Gateway] Could not record request:', (err as Error).message);
  }
}

/**
 * Token estimate for a request body.
 *
 * Rough on purpose. The authoritative number is what the provider reports, and
 * that is what gets billed and recorded.
 */
export function estimateRequestTokens(messages: Array<{ content?: unknown }>): number {
  let chars = 0;
  for (const message of messages) {
    const content = message?.content;
    if (typeof content === 'string') {
      chars += content.length;
    } else if (Array.isArray(content)) {
      for (const part of content) {
        const text = (part as { text?: unknown })?.text;
        if (typeof text === 'string') chars += text.length;
        // An image is billed as a fixed number of tokens by every provider
        // we support, so use that rather than its byte length.
        if ((part as { type?: string })?.type === 'image_url') chars += 4 * 350;
      }
    }
  }
  return Math.max(1, Math.ceil(chars / 4));
}

/** Daily token totals for the current month, for the usage chart. */
export async function getDailyUsage(userId: string, days = 30) {
  const start = new Date();
  start.setUTCDate(start.getUTCDate() - days);

  const rows = await prisma.gatewayRequest.findMany({
    where: { userId, createdAt: { gte: start } },
    select: { createdAt: true, totalTokens: true, status: true },
  });

  const buckets = new Map<string, { tokens: number; requests: number; errors: number }>();
  for (let i = days - 1; i >= 0; i--) {
    const day = new Date();
    day.setUTCDate(day.getUTCDate() - i);
    buckets.set(day.toISOString().slice(0, 10), { tokens: 0, requests: 0, errors: 0 });
  }

  for (const row of rows) {
    const key = row.createdAt.toISOString().slice(0, 10);
    const bucket = buckets.get(key);
    if (!bucket) continue;
    bucket.tokens += row.totalTokens;
    bucket.requests += 1;
    if (row.status === 'FAILURE') bucket.errors += 1;
  }

  return [...buckets.entries()].map(([date, value]) => ({ date, ...value }));
}

/** The most recent requests, newest first. */
export async function getRecentRequests(userId: string, limit = 50) {
  return prisma.gatewayRequest.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    take: Math.min(200, Math.max(1, limit)),
    select: {
      id: true,
      modelSlug: true,
      provider: true,
      upstreamModel: true,
      status: true,
      statusCode: true,
      latencyMs: true,
      inputTokens: true,
      outputTokens: true,
      totalTokens: true,
      fallbackTriggered: true,
      errorMessage: true,
      createdAt: true,
    },
  });
}
