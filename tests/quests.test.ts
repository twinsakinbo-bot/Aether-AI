import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const prismaMock = vi.hoisted(() => ({
  user: {
    findFirst: vi.fn(),
    findUnique: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
  },
  redeemCode: {
    create: vi.fn(),
    findFirst: vi.fn(),
    findMany: vi.fn(),
    updateMany: vi.fn(),
  },
  questCompletion: {
    findUnique: vi.fn(),
    create: vi.fn(),
    upsert: vi.fn(),
  },
  dailyCheckin: {
    findUnique: vi.fn(),
    upsert: vi.fn(),
  },
  walletTransaction: {
    create: vi.fn(),
  },
  $transaction: vi.fn(),
}));

vi.mock('@/lib/db/prisma', () => ({ prisma: prismaMock }));
vi.mock('@/lib/gateway/usage', () => ({ invalidateUserUsageCache: vi.fn() }));

import {
  QUESTS,
  getQuest,
  generateRedeemCode,
  completeQuest,
  redeemCode,
  linkTelegramChat,
} from '@/lib/gateway/quests';

/**
 * Quests and redemption codes.
 *
 * A code is money, so the single-use guarantee is the whole game: if two
 * requests can redeem the same code, the quest system pays twice. The tests
 * pin the guard, the ownership rule, the daily once-per-day rule, and the
 * race, because each of those was a real bug class in code that looked
 * correct when read.
 */

const USER = 'user-1';
const OTHER_USER = 'user-2';

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.$transaction.mockImplementation(async (ops: unknown[]) => {
    if (Array.isArray(ops)) return Promise.all(ops);
    return (ops as () => unknown)();
  });
});

describe('the quest catalogue', () => {
  it('every quest has an id, name, and a positive reward', () => {
    for (const quest of QUESTS) {
      expect(quest.id).toBeTruthy();
      expect(quest.name).toBeTruthy();
      expect(quest.rewardTokens).toBeGreaterThan(0);
    }
  });

  it('quest ids are unique', () => {
    const ids = QUESTS.map((q) => q.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('finds a quest by id and rejects an unknown one', () => {
    expect(getQuest('daily_checkin')?.rewardTokens).toBeGreaterThan(0);
    expect(getQuest('not-a-quest')).toBeNull();
  });
});

describe('code format', () => {
  it('generates codes in the AETHR-XXXXXX shape', () => {
    for (let i = 0; i < 50; i++) {
      expect(generateRedeemCode()).toMatch(/^AETHR-[A-HJ-NP-Z2-9]{6}$/);
    }
  });

  it('does not generate the same code twice in a row', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      seen.add(generateRedeemCode());
    }
    // 62^6 is astronomically large, so 200 draws colliding would mean the
    // generator is broken, not unlucky.
    expect(seen.size).toBe(200);
  });
});

describe('completing a quest issues a single-use code', () => {
  it('issues a code worth the quest reward', async () => {
    prismaMock.questCompletion.findUnique.mockResolvedValue(null);
    prismaMock.redeemCode.create.mockImplementation(async (args: { data: { code: string } }) => ({
      ...args.data,
      id: 'rc-1',
    }));

    const result = await completeQuest(USER, 'telegram_verify');
    expect(result.ok).toBe(true);
    expect(result.code?.tokens).toBe(5_000_000);
    expect(result.code?.code).toMatch(/^AETHR-/);
    expect(prismaMock.redeemCode.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ userId: USER, questId: 'telegram_verify' }) })
    );
  });

  it('returns the already-issued code instead of a second one', async () => {
    prismaMock.questCompletion.findUnique.mockResolvedValue({ userId: USER, questId: 'telegram_verify' });
    prismaMock.redeemCode.findFirst.mockResolvedValue({
      code: 'AETHR-AAAAAA',
      tokens: 5_000_000,
      status: 'active',
    });

    const result = await completeQuest(USER, 'telegram_verify');
    expect(result.ok).toBe(true);
    expect(result.code?.code).toBe('AETHR-AAAAAA');
    expect(prismaMock.redeemCode.create).not.toHaveBeenCalled();
  });

  it('refuses an unknown quest', async () => {
    const result = await completeQuest(USER, 'not-a-quest');
    expect(result.ok).toBe(false);
    expect(result.reason).toBeTruthy();
  });

  it('refuses a daily quest that was already done today', async () => {
    prismaMock.dailyCheckin.findUnique.mockResolvedValue({ userId: USER, streak: 3 });
    const result = await completeQuest(USER, 'daily_checkin');
    expect(result.ok).toBe(false);
    expect(prismaMock.redeemCode.create).not.toHaveBeenCalled();
  });

  it('completes a daily quest on a fresh day and advances the streak', async () => {
    prismaMock.dailyCheckin.findUnique.mockResolvedValue(null);
    prismaMock.questCompletion.findUnique.mockResolvedValue(null);
    prismaMock.redeemCode.create.mockImplementation(async (args: { data: { code: string } }) => ({
      ...args.data,
      id: 'rc-2',
    }));
    prismaMock.dailyCheckin.upsert.mockResolvedValue({ streak: 1 });

    const result = await completeQuest(USER, 'daily_checkin');
    expect(result.ok).toBe(true);
    // The upsert is what keeps the streak, so it must have been used.
    expect(prismaMock.dailyCheckin.upsert).toHaveBeenCalled();
  });
});

describe('redeeming a code', () => {
  it('rejects a malformed code without touching the database', async () => {
    const result = await redeemCode(USER, 'not-a-code');
    expect(result.ok).toBe(false);
    expect(result.message).toBeTruthy();
    expect(prismaMock.redeemCode.updateMany).not.toHaveBeenCalled();
  });

  it('credits the tokens when the guarded update matches', async () => {
    prismaMock.redeemCode.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.redeemCode.findFirst.mockResolvedValue({ tokens: 5_000_000 });
    prismaMock.user.update.mockResolvedValue({});
    prismaMock.walletTransaction.create.mockResolvedValue({});

    const result = await redeemCode(USER, 'AETHR-AAAAAA');
    expect(result.ok).toBe(true);
    expect(result.tokens).toBe(5_000_000);

    // The flip is guarded on the owner, so one account cannot spend another
    // account's code.
    const where = prismaMock.redeemCode.updateMany.mock.calls[0][0].where;
    expect(where).toEqual({
      code: 'AETHR-AAAAAA',
      userId: USER,
      status: 'active',
    });

    // The grant and the ledger row are written together.
    expect(prismaMock.$transaction).toHaveBeenCalled();
    const userUpdate = prismaMock.user.update.mock.calls[0][0];
    expect(userUpdate.data.bonusTokens).toEqual({ increment: 5_000_000 });
  });

  it('does not credit when the code is already spent', async () => {
    prismaMock.redeemCode.updateMany.mockResolvedValue({ count: 0 });
    prismaMock.redeemCode.findFirst.mockResolvedValue({
      userId: USER,
      status: 'redeemed',
    });

    const result = await redeemCode(USER, 'AETHR-AAAAAA');
    expect(result.ok).toBe(false);
    expect(prismaMock.user.update).not.toHaveBeenCalled();
    expect(prismaMock.walletTransaction.create).not.toHaveBeenCalled();
  });

  it('does not let another account redeem a code it does not own', async () => {
    prismaMock.redeemCode.updateMany.mockResolvedValue({ count: 0 });
    // The code exists, but it belongs to someone else. The where-guard already
    // rejected it, and the follow-up read must not change the answer.
    prismaMock.redeemCode.findFirst.mockResolvedValue({
      userId: OTHER_USER,
      status: 'active',
    });

    const result = await redeemCode(OTHER_USER, 'AETHR-AAAAAA');
    expect(result.ok).toBe(false);
    expect(prismaMock.user.update).not.toHaveBeenCalled();
    expect(prismaMock.walletTransaction.create).not.toHaveBeenCalled();
  });

  it('two racers cannot both redeem: the loser sees count 0', async () => {
    // The database enforces the race. The first updateMany matches 1 row and
    // flips it; the second matches 0 rows because the status is no longer
    // active. This pins that the credit is keyed on the count, not on the
    // read that follows it.
    prismaMock.redeemCode.updateMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });

    const first = await redeemCode(USER, 'AETHR-BBBBBB');
    expect(first.ok).toBe(true);

    vi.clearAllMocks();
    prismaMock.redeemCode.updateMany.mockResolvedValueOnce({ count: 0 });
    prismaMock.redeemCode.findFirst.mockResolvedValue({
      userId: USER,
      status: 'redeemed',
    });
    prismaMock.$transaction.mockImplementation(async (ops: unknown[]) =>
      Array.isArray(ops) ? Promise.all(ops) : (ops as () => unknown)()
    );

    const second = await redeemCode(USER, 'AETHR-BBBBBB');
    expect(second.ok).toBe(false);
    expect(second.message).toContain('already been redeemed');
  });
});

describe('linking a Telegram chat', () => {
  it('links a chat to the account', async () => {
    prismaMock.user.findFirst.mockResolvedValue(null);
    prismaMock.user.findUnique.mockResolvedValue({
      telegramChatId: null,
      telegramVerifiedAt: null,
    });
    prismaMock.user.update.mockResolvedValue({});

    const result = await linkTelegramChat(USER, 'tg-123');
    expect(result.ok).toBe(true);
    expect(prismaMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: USER },
        data: expect.objectContaining({ telegramChatId: 'tg-123' }),
      })
    );
  });

  it('refuses a chat that belongs to another account', async () => {
    prismaMock.user.findFirst.mockResolvedValue({ id: OTHER_USER });
    prismaMock.user.findUnique.mockResolvedValue({
      telegramChatId: null,
      telegramVerifiedAt: null,
    });

    const result = await linkTelegramChat(USER, 'tg-123');
    expect(result.ok).toBe(false);
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it('refuses when the account row cannot be read', async () => {
    prismaMock.user.findFirst.mockResolvedValue(null);
    prismaMock.user.findUnique.mockResolvedValue(null);

    const result = await linkTelegramChat(USER, 'tg-123');
    expect(result.ok).toBe(false);
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it('releases the old chat when the account links a second Telegram', async () => {
    // The account was already linked to tg-old. Linking tg-new must release
    // tg-old first, otherwise the old chat can still act for the account and
    // the two chats both look linked.
    prismaMock.user.findFirst.mockResolvedValue(null);
    prismaMock.user.findUnique.mockResolvedValue({
      telegramChatId: 'tg-old',
      telegramVerifiedAt: new Date(),
    });
    prismaMock.user.update.mockResolvedValue({});

    const result = await linkTelegramChat(USER, 'tg-new');
    expect(result.ok).toBe(true);

    const updateCalls = prismaMock.user.update.mock.calls;
    expect(updateCalls[0][0]).toEqual(
      expect.objectContaining({
        where: { id: USER },
        data: expect.objectContaining({ telegramChatId: null }),
      })
    );
    expect(updateCalls[1][0]).toEqual(
      expect.objectContaining({
        where: { id: USER },
        data: expect.objectContaining({ telegramChatId: 'tg-new' }),
      })
    );
  });

  it('keeps the original verification timestamp when relinking', async () => {
    const verifiedAt = new Date('2024-01-01T00:00:00.000Z');
    prismaMock.user.findFirst.mockResolvedValue(null);
    prismaMock.user.findUnique.mockResolvedValue({
      telegramChatId: 'tg-same',
      telegramVerifiedAt: verifiedAt,
    });
    prismaMock.user.update.mockResolvedValue({});

    const result = await linkTelegramChat(USER, 'tg-same');
    expect(result.ok).toBe(true);
    expect(prismaMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ telegramVerifiedAt: verifiedAt }),
      })
    );
  });
});
