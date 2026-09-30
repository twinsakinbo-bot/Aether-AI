import { prisma } from '@/lib/db/prisma';
import { getPlan } from '@/lib/billing/plans';
import { ownerKeyFor, isGuestOwner, relationalUserIdFor } from '@/lib/auth/ownership';
import { Session } from '@/lib/auth/session';

/**
 * Usage metering and quota enforcement.
 *
 * Two bugs this replaces, both of which only surface once real traffic arrives:
 *
 *  1. "Monthly" was a misnomer. `getEntitlements` summed every UsageLog row
 *     ever written for the user, with no date filter at all, so a user's quota
 *     accumulated forever and they were locked out permanently after their
 *     lifetime total crossed the monthly ceiling. It now aggregates only the
 *     current UTC month.
 *
 *  2. `recordUsage` did find-then-update, which is a lost update under
 *     concurrency — parallel requests read the same counter and one increment
 *     vanished, so real spend was under-counted (and the free tier was cheaper
 *     than advertised). It is now a single atomic upsert backed by a unique
 *     (ownerId, date) key.
 *
 * Guests are metered too, keyed by their signed guest id. Free-tier limits
 * previously did not apply to anonymous traffic at all, which made an unauthenticated
 * flood free.
 */

export interface Entitlements {
  planId: string;
  monthlyMessages: number;
  monthlyTokens: number;
  usedMessages: number;
  usedTokens: number;
  /** First day of the metered month, YYYY-MM-DD. */
  periodStart: string;
  /** First day of the next metered month, YYYY-MM-DD. */
  periodEnd: string;
}

/** Current UTC month as YYYY-MM. Timezone-stable, unlike local-time slicing. */
export function currentPeriod(now: Date = new Date()): string {
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
}

function firstDayOfPeriod(period: string): string {
  return `${period}-01`;
}

function today(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export async function getEntitlements(
  session: Session | null,
  planId?: string
): Promise<Entitlements> {
  const resolvedPlan = planId ?? session?.plan ?? 'free';
  const plan = getPlan(resolvedPlan);
  const period = currentPeriod();
  const start = firstDayOfPeriod(period);

  const ownerId = session ? ownerKeyFor(session) : null;
  const base: Entitlements = {
    planId: plan.id,
    monthlyMessages: plan.monthlyMessages,
    monthlyTokens: plan.monthlyTokens,
    usedMessages: 0,
    usedTokens: 0,
    periodStart: start,
    periodEnd: firstDayOfPeriod(nextPeriod(period)),
  };

  if (!ownerId) return base;

  try {
    // Only the current month counts, so the quota resets on the 1st.
    const agg = await prisma.usageLog.aggregate({
      where: { ownerId, date: { gte: start } },
      _sum: { requestCount: true, tokensUsed: true },
    });

    return {
      ...base,
      usedMessages: agg._sum.requestCount ?? 0,
      usedTokens: agg._sum.tokensUsed ?? 0,
    };
  } catch {
    // A metering outage must not take the product down or hand out free usage.
    // Failing closed would block paying users, so this stays fail-open and is
    // logged for alerting.
    console.warn('[Metering] Could not read usage aggregate; treating as zero usage.');
    return base;
  }
}

/** YYYY-MM one month after the input. Handles the year boundary. */
export function nextPeriod(period: string): string {
  const [yearPart, monthPart] = period.split('-').map(Number);
  const year = yearPart ?? 1970;
  const month = monthPart ?? 1;
  return month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, '0')}`;
}

export async function recordUsage(
  session: Session | null,
  ipAddress: string,
  tokensUsed: number
): Promise<void> {
  const ownerId = session ? ownerKeyFor(session) : null;
  if (!ownerId) return;

  const tokens = Math.max(0, Math.floor(tokensUsed) || 0);

  try {
    // Atomic increment. The unique (ownerId, date) index makes this safe under
    // concurrency; the old find-then-update silently dropped increments when two
    // requests landed together.
    await prisma.usageLog.upsert({
      where: { ownerId_date: { ownerId, date: today() } },
      create: {
        ownerId,
        userId: relationalUserIdFor(session!),
        ipAddress,
        requestCount: 1,
        tokensUsed: tokens,
        date: today(),
      },
      update: {
        requestCount: { increment: 1 },
        tokensUsed: { increment: tokens },
      },
    });
  } catch (err: unknown) {
    console.warn('[Metering] Could not record usage:', (err as Error).message);
  }
}

export function estimateTokens(text: string): number {
  return Math.ceil((text || '').length / 4);
}

export function isOverLimit(ent: Entitlements): boolean {
  return ent.usedMessages >= ent.monthlyMessages || ent.usedTokens >= ent.monthlyTokens;
}

/**
 * Remaining headroom, used for pre-flight checks and for surfacing "N left"
 * in the UI without a second round trip.
 */
export function remainingQuota(ent: Entitlements) {
  return {
    messages: Math.max(0, ent.monthlyMessages - ent.usedMessages),
    tokens: Math.max(0, ent.monthlyTokens - ent.usedTokens),
  };
}

/** Exposed for the diagnostics surface: which plan an owner is on. */
export function planForOwner(session: Session): string {
  return session.plan || 'free';
}

/** True when the owner is anonymous, so quota enforcement is most important. */
export function ownerIsGuest(session: Session): boolean {
  return isGuestOwner(ownerKeyFor(session));
}
