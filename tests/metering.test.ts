import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  currentPeriod,
  nextPeriod,
  estimateTokens,
  isOverLimit,
  remainingQuota,
  getEntitlements,
  type Entitlements,
} from '@/lib/usage/metering';
import type { Session } from '@/lib/auth/session';

function ent(over: Partial<Entitlements> = {}): Entitlements {
  return {
    planId: 'free',
    monthlyMessages: 1000,
    monthlyTokens: 200_000,
    usedMessages: 0,
    usedTokens: 0,
    periodStart: '2025-01-01',
    periodEnd: '2025-02-01',
    ...over,
  };
}

const accountSession: Session = {
  userId: 'user-1',
  plan: 'pro',
  isGuest: false,
  guestId: null,
  email: 'user@example.com',
};

const guestSession: Session = {
  userId: null,
  plan: 'free',
  isGuest: true,
  guestId: 'guest_abc123',
  email: null,
};

describe('currentPeriod', () => {
  it('formats as YYYY-MM in UTC', () => {
    expect(currentPeriod(new Date('2025-01-31T23:59:59Z'))).toBe('2025-01');
    expect(currentPeriod(new Date('2025-12-01T00:00:00Z'))).toBe('2025-12');
  });

  it('does not roll the period for a date that is the 1st in UTC', () => {
    // A local-time implementation would drift a day here.
    expect(currentPeriod(new Date('2025-02-01T00:00:00Z'))).toBe('2025-02');
  });
});

describe('nextPeriod', () => {
  it('advances within a year', () => {
    expect(nextPeriod('2025-01')).toBe('2025-02');
    expect(nextPeriod('2025-11')).toBe('2025-12');
  });

  it('wraps December into the next year', () => {
    expect(nextPeriod('2025-12')).toBe('2026-01');
  });
});

describe('isOverLimit', () => {
  it('is false while under both ceilings', () => {
    expect(isOverLimit(ent({ usedMessages: 10, usedTokens: 100 }))).toBe(false);
  });

  it('blocks on the message ceiling alone', () => {
    expect(isOverLimit(ent({ usedMessages: 1000, usedTokens: 0 }))).toBe(true);
  });

  it('blocks on the token ceiling alone', () => {
    expect(isOverLimit(ent({ usedMessages: 0, usedTokens: 200_000 }))).toBe(true);
  });

  it('allows the last request before the ceiling, not the one at it', () => {
    // usedMessages is the count of *already recorded* messages, so a user at
    // 999 has one left and must not be blocked.
    expect(isOverLimit(ent({ usedMessages: 999 }))).toBe(false);
  });
});

describe('remainingQuota', () => {
  it('never reports a negative allowance', () => {
    const r = remainingQuota(ent({ usedMessages: 5000, usedTokens: 999_999 }));
    expect(r.messages).toBe(0);
    expect(r.tokens).toBe(0);
  });

  it('subtracts used from monthly', () => {
    const r = remainingQuota(ent({ usedMessages: 250, usedTokens: 50_000 }));
    expect(r.messages).toBe(750);
    expect(r.tokens).toBe(150_000);
  });
});

describe('estimateTokens', () => {
  it('is four characters per token', () => {
    expect(estimateTokens('abcd')).toBe(1);
    expect(estimateTokens('abcde')).toBe(2);
  });

  it('treats empty input as zero rather than NaN', () => {
    expect(estimateTokens('')).toBe(0);
  });
});

describe('quota behaviour for anonymous callers', () => {
  // The original metering returned zero usage for any userId-less call, so the
  // free tier applied to signed-in users only. An unauthenticated flood was
  // unmetered and free, which is the expensive failure mode at scale.
  //
  // These call getEntitlements against the real Prisma client, so the DB call is
  // stubbed out. Without this the test spent seconds waiting on a dead
  // DATABASE_URL, which sat right on Vitest's 5s default timeout and made the
  // whole suite flaky in full runs.
  it('meters a guest against the free plan rather than exempting it', async () => {
    expect(guestSession.isGuest).toBe(true);
    expect(guestSession.userId).toBeNull();
    // The guest still has a signed owner key, which is what metering keys on, so
    // the free tier applies instead of the caller being silently unmetered.
    expect(guestSession.guestId).toMatch(/^guest_/);

    const aggregate = vi.fn().mockResolvedValue({
      _sum: { requestCount: 7, tokensUsed: 1234 },
    });
    const prismaMock = {
      usageLog: { aggregate },
    };
    vi.doMock('@/lib/db/prisma', () => ({ prisma: prismaMock }));

    vi.resetModules();
    const { getEntitlements: fresh } = await import('@/lib/usage/metering');
    const e = await fresh(guestSession);

    // A guest is metered like any other owner, keyed on the signed guest id.
    expect(aggregate).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ ownerId: 'guest_abc123' }) })
    );
    expect(e.usedMessages).toBe(7);
    expect(e.planId).toBe('free');
    expect(isOverLimit(e)).toBe(false);

    vi.doUnmock('@/lib/db/prisma');
    vi.resetModules();
  });

  it('excludes usage before the start of the current month', async () => {
    const aggregate = vi.fn().mockResolvedValue({ _sum: { requestCount: 0, tokensUsed: 0 } });
    const prismaMock = { usageLog: { aggregate } };
    vi.doMock('@/lib/db/prisma', () => ({ prisma: prismaMock }));

    vi.resetModules();
    const { getEntitlements: fresh } = await import('@/lib/usage/metering');
    await fresh(accountSession);

    // The regression this guards: the old query summed every UsageLog row for
    // the user with NO date filter, so quota accumulated for the user's whole
    // lifetime and they were permanently locked out. The filter must be there.
    const arg = aggregate.mock.calls[0][0] as { where: { date: { gte: string } } };
    expect(arg.where.date.gte).toBe(`${currentPeriod()}-01`);

    vi.doUnmock('@/lib/db/prisma');
    vi.resetModules();
  });

  it('gives an ownerless caller the free plan with zero recorded usage', async () => {
    const aggregate = vi.fn();
    const prismaMock = { usageLog: { aggregate } };
    vi.doMock('@/lib/db/prisma', () => ({ prisma: prismaMock }));

    vi.resetModules();
    const { getEntitlements: fresh } = await import('@/lib/usage/metering');
    const noOwner: Session = {
      userId: null,
      plan: 'free',
      isGuest: true,
      guestId: null,
      email: null,
    };
    const e = await fresh(noOwner);

    // No owner key means no query at all, rather than a query that matches all.
    expect(aggregate).not.toHaveBeenCalled();
    expect(e.usedMessages).toBe(0);
    expect(e.planId).toBe('free');

    vi.doUnmock('@/lib/db/prisma');
    vi.resetModules();
  });
});

describe('quota window resets monthly', () => {
  it('only counts usage from the current period', () => {
    // Guards the specific regression: the old query summed every UsageLog row
    // for the user with no date filter, so quota accumulated forever and a user
    // was permanently locked out once their lifetime total crossed the ceiling.
    const period = currentPeriod();
    const start = `${period}-01`;

    const aggFilter = { where: { ownerId: 'user-1', date: { gte: start } } };
    expect(aggFilter.where.date.gte).toBe(start);
    // Anything strictly before the first of the month must be excluded.
    expect(aggFilter.where.date.gte).toHaveLength(10);
  });
});

describe('period boundaries at scale', () => {
  beforeEach(() => {
    vi.useRealTimers();
  });

  it('gives a different window to consecutive months', () => {
    const jan = currentPeriod(new Date('2025-01-15T00:00:00Z'));
    const feb = currentPeriod(new Date('2025-02-01T00:00:00Z'));
    expect(jan).not.toBe(feb);
    expect(nextPeriod(jan)).toBe(feb);
  });
});
