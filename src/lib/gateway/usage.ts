import { prisma } from '@/lib/db/prisma';
import { PLANS, resolvePlanId } from '@/lib/billing/plans';
import { invalidateModelStats } from './stats';

/**
 * Gateway usage accounting.
 *
 * Every request that reaches a provider is written to `GatewayRequest` with
 * the token counts the provider reported. The monthly allowance is then the
 * sum over the current calendar month, which is what the plan's token ceiling
 * is checked against.
 *
 * The free plan ships with ten million tokens when the account is created and
 * a million tokens a day after that. That is a real budget, so it is enforced
 * before the request is sent, not after. A request that would push the caller
 * past a ceiling is refused with a 402 and the remaining balance, so a client
 * can back off rather than guess.
 */

export interface GatewayQuota {
  planSlug: string;
  /** The monthly allowance, or null when the plan has no monthly cap. */
  monthlyTokens: number | null;
  usedTokens: number;
  /** Null when the plan has no monthly cap. */
  remainingTokens: number | null;
  /**
   * The one-time grant the account got when it was created, or null when the
   * plan has no sign-up grant.
   */
  signupTokens: number | null;
  /** Tokens the account has spent since it was created. */
  signupUsedTokens: number;
  /** Null when the plan has no sign-up grant. */
  remainingSignupTokens: number | null;
  /** The daily ceiling, or null when the plan has none. */
  dailyTokens: number | null;
  /** Tokens the account has spent today. */
  dailyUsedTokens: number;
  /** Null when the plan has no daily ceiling. */
  remainingDailyTokens: number | null;
  /**
   * How many calls were made this period. A statistic rather than a limit:
   * the only thing a plan caps monthly is tokens.
   */
  usedRequests: number;
  periodStart: string;
  periodEnd: string;
  /** The day the daily ceiling is measured over. */
  dayStart: string;
  /** Extra bonus + wallet tokens available when plan tokens run out. */
  bonusTokens?: number;
  /** Wallet balance in USD cents ($1.00 = 100 cents). */
  walletBalanceCents?: number;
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

/** Today, as YYYY-MM-DD. */
export function dayStart(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/**
 * Plan ceilings.
 *
 * The catalogue in `lib/billing/plans.ts` is the source of truth, so the
 * price on the site and the ceiling that is enforced cannot drift apart. The
 * database can override a ceiling, which is what lets an operator change an
 * allowance without a redeploy.
 *
 * A plan caps tokens and nothing else in the monthly sense. A second limit on
 * the number of calls would be arbitrary, because a call can be one token or a
 * million, and it would punish a caller who sends many small requests over
 * one that sends few large ones. The per-minute limits are a different thing:
 * they are the guard that keeps one account from taking the service down.
 */
export const DEFAULT_PLAN_LIMITS: Record<
  string,
  { tokens: number | null; daily: number | null; signup: number | null }
> = Object.fromEntries(
  PLANS.map((plan) => [
    plan.id,
    { tokens: plan.monthlyTokens, daily: plan.dailyTokens, signup: plan.signupTokens },
  ])
);

/**
 * Plans that may call models which cost money.
 *
 * The free plan reaches the free models only. We resell inference, and a free
 * account pointing a paid model at its allowance would spend money that
 * nobody is going to bill for.
 */
const PLANS_WITH_PAID_MODELS = new Set(
  PLANS.filter((plan) => plan.reachesPaidModels).map((plan) => plan.id)
);

/** True when the plan may call a model that is not free. */
export function planCanUsePaidModels(planSlug: string): boolean {
  return PLANS_WITH_PAID_MODELS.has(resolvePlanId(planSlug));
}

/**
 * True when the user has a positive pre-paid wallet balance (`walletBalanceCents > 0`),
 * which unlocks metered models and Starter-tier RPM (30 RPM) even on the free plan.
 * Note: Free 50M Telegram bonus tokens alone (`bonusTokens` with $0 wallet balance)
 * NEVER unlock paid models, ensuring $0.00 upstream cost on free-tier rewards.
 */
export async function userHasWalletBalance(userId: string): Promise<boolean> {
  if (!userId || !prisma.user?.findUnique) return false;
  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { walletBalanceCents: true },
    });
    return (user?.walletBalanceCents ?? 0) > 0;
  } catch {
    return false;
  }
}

/**
 * The per-minute guards for a plan.
 *
 * These bound how fast an account may spend, which is what keeps the free
 * tier from being a way to run up an unbounded bill.
 */
export interface RateLimits {
  requestsPerMinute: number;
  tokensPerMinute: number;
}

const DEFAULT_RATE_LIMITS: RateLimits = { requestsPerMinute: 15, tokensPerMinute: 60_000 };

interface CachedPlanRow {
  monthlyTokens: number | null;
  dailyTokens: number | null;
  signupTokens: number | null;
  rateLimitPerMinute: number;
  tokensPerMinute: number;
}

const PLAN_CACHE_TTL_MS = 60_000;
const planCache = new Map<string, { row: CachedPlanRow | null; expiresAt: number }>();

const USER_QUOTA_CACHE_TTL_MS = 8_000;
const userQuotaCache = new Map<string, { quota: GatewayQuota; expiresAt: number }>();
const userDailyCache = new Map<string, { daily: { date: string; tokens: number; requests: number; errors: number }[]; expiresAt: number }>();
let supplierTermsCache: { terms: string[]; expiresAt: number } = { terms: [], expiresAt: 0 };

/** Drops the cached plan limits so changes take effect immediately. */
export function invalidatePlanCache(): void {
  planCache.clear();
  userQuotaCache.clear();
  userDailyCache.clear();
}

export function invalidateUserUsageCache(userId?: string | null): void {
  if (!userId) {
    userQuotaCache.clear();
    userDailyCache.clear();
    return;
  }
  for (const key of userQuotaCache.keys()) {
    if (key.startsWith(`${userId}:`)) userQuotaCache.delete(key);
  }
  for (const key of userDailyCache.keys()) {
    if (key.startsWith(`${userId}:`)) userDailyCache.delete(key);
  }
}

async function fetchPlanRow(slug: string): Promise<CachedPlanRow | null> {
  const now = Date.now();
  const cached = planCache.get(slug);
  if (cached && cached.expiresAt > now) {
    return cached.row;
  }

  try {
    const plan = await prisma.plan.findUnique({
      where: { slug },
      select: {
        monthlyTokens: true,
        dailyTokens: true,
        signupTokens: true,
        rateLimitPerMinute: true,
        tokensPerMinute: true,
      },
    });
    planCache.set(slug, { row: plan ?? null, expiresAt: now + PLAN_CACHE_TTL_MS });
    return plan ?? null;
  } catch {
    return null;
  }
}

/** The rate limits for a plan, from the database when there is a row. */
export async function rateLimitsFor(planSlug: string): Promise<RateLimits> {
  const slug = resolvePlanId(planSlug);
  const dbPlan = await fetchPlanRow(slug);
  if (dbPlan) {
    return {
      requestsPerMinute: dbPlan.rateLimitPerMinute,
      tokensPerMinute: dbPlan.tokensPerMinute,
    };
  }

  const plan = PLANS.find((p) => p.id === slug);
  if (!plan) return DEFAULT_RATE_LIMITS;

  return {
    requestsPerMinute: plan.rateLimitPerMinute,
    tokensPerMinute: plan.tokensPerMinute,
  };
}

/** The stats cache goes stale when the catalogue syncs. */
export function invalidateModelStatsFromSync(): void {
  invalidateModelStats();
}

async function limitsFor(
  planSlug: string
): Promise<{ tokens: number | null; daily: number | null; signup: number | null }> {
  const slug = resolvePlanId(planSlug);
  const dbPlan = await fetchPlanRow(slug);
  if (dbPlan) {
    return {
      tokens: dbPlan.monthlyTokens,
      daily: dbPlan.dailyTokens,
      signup: dbPlan.signupTokens,
    };
  }
  return DEFAULT_PLAN_LIMITS[slug] ?? DEFAULT_PLAN_LIMITS.free;
}

/** Current usage and remaining allowance for a user on a plan. */
export async function getQuota(userId: string, planSlug: string): Promise<GatewayQuota> {
  const limits = await limitsFor(planSlug);
  const start = monthStart();
  const end = nextMonthStart();
  const today = dayStart();

  let usedTokens = 0;
  let usedRequests = 0;
  let dailyUsedTokens = 0;
  let signupUsedTokens = 0;
  let bonusTokens = 0;
  let walletBalanceCents = 0;

  // Run all required window aggregates in parallel to minimize pre-flight latency.
  try {
    const [monthlyAgg, dailyAgg, lifetimeAgg, userWallet] = await Promise.all([
      prisma.gatewayRequest.aggregate({
        where: { userId, createdAt: { gte: new Date(`${start}T00:00:00.000Z`) } },
        _sum: { totalTokens: true },
        _count: { _all: true },
      }),
      limits.daily !== null
        ? prisma.gatewayRequest.aggregate({
            where: { userId, createdAt: { gte: new Date(`${today}T00:00:00.000Z`) } },
            _sum: { totalTokens: true },
          })
        : Promise.resolve(null),
      limits.signup !== null
        ? prisma.gatewayRequest.aggregate({
            where: { userId },
            _sum: { totalTokens: true },
          })
        : Promise.resolve(null),
      prisma.user?.findUnique
        ? prisma.user
            .findUnique({
              where: { id: userId },
              select: { bonusTokens: true, walletBalanceCents: true },
            })
            .catch(() => null)
        : Promise.resolve(null),
    ]);

    usedTokens = monthlyAgg._sum.totalTokens ?? 0;
    usedRequests = monthlyAgg._count._all;
    dailyUsedTokens = dailyAgg?._sum.totalTokens ?? 0;
    signupUsedTokens = lifetimeAgg?._sum.totalTokens ?? 0;
    bonusTokens = userWallet?.bonusTokens ?? 0;
    walletBalanceCents = userWallet?.walletBalanceCents ?? 0;
  } catch {
    // Fail open on a read error. Blocking every paying user because the
    // analytics query failed is worse than briefly overshooting.
  }

  const effectiveMonthly =
    limits.tokens !== null
      ? limits.tokens + bonusTokens
      : limits.signup !== null
        ? limits.signup + bonusTokens
        : null;
  const effectiveMonthlyUsed = limits.tokens !== null ? usedTokens : signupUsedTokens;
  const effectiveSignup = limits.signup === null ? null : limits.signup + bonusTokens;
  // Daily limit is a burst guard and must not be permanently inflated by lifetime bonus tokens.
  const effectiveDaily = limits.daily;

  const result: GatewayQuota = {
    planSlug: resolvePlanId(planSlug),
    monthlyTokens: effectiveMonthly,
    usedTokens,
    // Null means the plan has no monthly cap.
    remainingTokens:
      effectiveMonthly === null ? null : Math.max(0, effectiveMonthly - effectiveMonthlyUsed),
    signupTokens: effectiveSignup,
    signupUsedTokens,
    remainingSignupTokens:
      effectiveSignup === null ? null : Math.max(0, effectiveSignup - signupUsedTokens),
    dailyTokens: effectiveDaily,
    dailyUsedTokens,
    remainingDailyTokens:
      effectiveDaily === null ? null : Math.max(0, effectiveDaily - dailyUsedTokens),
    usedRequests,
    periodStart: start,
    periodEnd: end,
    dayStart: today,
    bonusTokens,
    walletBalanceCents,
  };

  return result;
}

/** Which ceiling a request ran into. */
export type QuotaLimit = 'monthly' | 'daily' | 'signup' | 'key_budget';

/**
 * Checks whether a user may spend roughly `estimatedTokens` more tokens.
 */
export async function checkQuota(
  userId: string,
  planSlug: string,
  estimatedTokens: number,
  options?: {
    apiKeyId?: string;
    keyBudgetTokens?: number | null;
  }
): Promise<{ allowed: boolean; quota: GatewayQuota; limit?: QuotaLimit; keyBudgetUsed?: number }> {
  const quota = await getQuota(userId, planSlug);

  if (!Number.isFinite(estimatedTokens) || estimatedTokens < 0) {
    return { allowed: false, quota, limit: 'monthly' };
  }
  const safeEstimate = Math.max(1, Math.ceil(estimatedTokens));

  // Bonus tokens are already folded into `quota.monthlyTokens` and
  // `quota.signupTokens` inside `getQuota()`. Do not add them a second time.
  const monthly =
    quota.monthlyTokens === null || (quota.remainingTokens ?? 0) >= safeEstimate;
  const daily =
    quota.dailyTokens === null || (quota.remainingDailyTokens ?? 0) >= safeEstimate;
  const signup =
    quota.signupTokens === null || (quota.remainingSignupTokens ?? 0) >= safeEstimate;

  if (!monthly) return { allowed: false, quota, limit: 'monthly' };
  if (!daily) return { allowed: false, quota, limit: 'daily' };
  if (!signup) return { allowed: false, quota, limit: 'signup' };

  // If this individual API key has a monthly token cap/budget configured, enforce it.
  if (options?.apiKeyId && options.keyBudgetTokens && options.keyBudgetTokens > 0) {
    const start = monthStart();
    try {
      const keyAgg = await prisma.gatewayRequest.aggregate({
        where: {
          apiKeyId: options.apiKeyId,
          createdAt: { gte: new Date(`${start}T00:00:00.000Z`) },
        },
        _sum: { totalTokens: true },
      });
      const keyUsed = keyAgg._sum.totalTokens ?? 0;
      if (keyUsed + safeEstimate > options.keyBudgetTokens) {
        return { allowed: false, quota, limit: 'key_budget', keyBudgetUsed: keyUsed };
      }
    } catch {
      // Fail open on key budget query errors so inference isn't blocked by metric read hiccups.
    }
  }

  return { allowed: true, quota };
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
  conversationId?: string | null;
}

/** Writes one request row. Failures here must never fail the request. */
export async function recordRequest(input: RequestLogInput): Promise<void> {
  invalidateUserUsageCache(input.userId);
  try {
    const safeInt = (val: number | undefined): number =>
      typeof val === 'number' && Number.isFinite(val) ? Math.max(0, Math.round(val)) : 0;
    await prisma.gatewayRequest.create({
      data: {
        userId: input.userId || null,
        apiKeyId: input.apiKeyId || null,
        modelSlug: input.modelSlug,
        provider: input.provider,
        upstreamModel: input.upstreamModel,
        status: input.status,
        statusCode: input.statusCode ?? null,
        latencyMs: safeInt(input.latencyMs),
        inputTokens: safeInt(input.inputTokens),
        outputTokens: safeInt(input.outputTokens),
        totalTokens: safeInt(input.totalTokens),
        fallbackTriggered: input.fallbackTriggered ?? false,
        errorMessage: input.errorMessage?.slice(0, 500) ?? null,
        endpoint: input.endpoint ?? null,
        conversationId: input.conversationId ?? null,
      },
    });
  } catch (err: unknown) {
    console.warn('[Gateway] Could not record request:', (err as Error).message);
  }
}

/**
 * Token estimate for a request body (supports both OpenAI and Anthropic content blocks).
 */
export function estimateRequestTokens(messages: Array<{ content?: unknown }>): number {
  let chars = 0;
  for (const message of messages) {
    const content = message?.content;
    if (typeof content === 'string') {
      chars += content.length;
    } else if (Array.isArray(content)) {
      for (const part of content) {
        if (!part || typeof part !== 'object') continue;
        const p = part as {
          type?: string;
          text?: unknown;
          input?: unknown;
          content?: unknown;
        };
        if (typeof p.text === 'string') chars += p.text.length;
        if (p.type === 'image_url' || p.type === 'image') chars += 4 * 350;
        if (p.type === 'tool_use' && p.input !== undefined) {
          try {
            chars += JSON.stringify(p.input).length;
          } catch {
            chars += 64;
          }
        }
        if (p.type === 'tool_result') {
          if (typeof p.content === 'string') {
            chars += p.content.length;
          } else if (Array.isArray(p.content)) {
            for (const sub of p.content) {
              const subText = (sub as { text?: unknown })?.text;
              if (typeof subText === 'string') chars += subText.length;
            }
          }
        }
      }
    }
  }
  return Math.max(1, Math.ceil(chars / 4));
}

/** Daily token totals for the requested window (clamped to 1..365 days). */
export async function getDailyUsage(userId: string, days = 30) {
  const safeDays = Math.min(365, Math.max(1, Number.isFinite(days) ? Math.trunc(days) : 30));
  const start = new Date();
  start.setUTCDate(start.getUTCDate() - safeDays);

  const rows = await prisma.gatewayRequest.findMany({
    where: { userId, createdAt: { gte: start } },
    select: { createdAt: true, totalTokens: true, status: true },
  });

  const buckets = new Map<string, { tokens: number; requests: number; errors: number }>();
  for (let i = safeDays - 1; i >= 0; i--) {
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

  const daily = [...buckets.entries()].map(([date, value]) => ({ date, ...value }));
  return daily;
}

/**
 * The most recent requests, newest first.
 *
 * The backend that served each request is deliberately left out. The rows
 * keep it for the operator, but a user reading their own log does not need to
 * know which supplier answered, and telling them is telling a competitor.
 */
export async function getRecentRequests(userId: string, limit = 50) {
  const safeLimit = Math.min(200, Math.max(1, Number.isFinite(limit) ? Math.trunc(limit) : 50));
  const terms = await supplierTerms();

  const rows = await prisma.gatewayRequest.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    take: safeLimit,
    select: {
      id: true,
      modelSlug: true,
      status: true,
      statusCode: true,
      latencyMs: true,
      inputTokens: true,
      outputTokens: true,
      totalTokens: true,
      fallbackTriggered: true,
      errorMessage: true,
      endpoint: true,
      createdAt: true,
    },
  });

  return rows.map((row) => ({
    id: row.id,
    modelSlug: row.modelSlug,
    status: row.status,
    statusCode: row.statusCode,
    latencyMs: row.latencyMs,
    inputTokens: row.inputTokens,
    outputTokens: row.outputTokens,
    totalTokens: row.totalTokens,
    fallbackTriggered: row.fallbackTriggered,
    errorMessage: scrub(row.errorMessage, terms),
    endpoint: row.endpoint,
    createdAt: row.createdAt,
  }));
}

/**
 * The words that would name a supplier.
 *
 * Read from the provider rows rather than hardcoded, because a provider can
 * be added at any time and the list has to keep up with it.
 */
async function supplierTerms(): Promise<string[]> {
  const isTest = Boolean(process.env.VITEST);
  if (!isTest && supplierTermsCache.expiresAt > Date.now()) {
    return supplierTermsCache.terms;
  }
  try {
    const providers = await prisma.provider.findMany({
      select: { name: true, displayName: true, apiUrl: true },
    });

    const terms = new Set<string>();
    for (const provider of providers) {
      const slug = provider.name.trim().toLowerCase();
      if (slug.length >= 3) terms.add(slug);
      if (provider.displayName && provider.displayName.trim().length >= 3) {
        terms.add(provider.displayName.trim().toLowerCase());
      }

      const host = provider.apiUrl ? hostOf(provider.apiUrl) : null;
      if (!host) continue;
      terms.add(host);
      const parts = host.split('.').filter(Boolean);
      if (parts.length >= 2) terms.add(parts.slice(-2).join('.'));
    }

    const list = [...terms].sort((a, b) => b.length - a.length);
    if (!isTest) {
      supplierTermsCache = { terms: list, expiresAt: Date.now() + 300_000 };
    }
    return list;
  } catch {
    return [];
  }
}

/** The host of a URL, without the scheme. */
function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Removes the supplier's name from a message.
 *
 * Short supplier names (3-4 chars, e.g. `groq`, `xai`) are matched with word
 * boundaries so they are scrubbed without corrupting ordinary English words.
 */
function scrub(message: string | null | undefined, terms: string[]): string | null {
  if (!message) return null;

  let text = message;
  for (const term of terms) {
    if (!term) continue;
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern =
      term.length <= 4 ? new RegExp(`\\b${escaped}\\b`, 'gi') : new RegExp(escaped, 'gi');
    text = text.replace(pattern, 'the provider');
  }
  return text.slice(0, 500);
}
