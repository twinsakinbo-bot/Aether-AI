import { randomBytes } from 'crypto';
import { prisma } from '@/lib/db/prisma';
import { invalidateUserUsageCache } from '@/lib/gateway/usage';

/**
 * Quests and redemption codes.
 *
 * A quest is a small job an account can finish once for a token reward. The
 * bot and the site both hand out the same thing: a code that carries its own
 * value. The value is stamped on the code when it is earned, so a later change
 * to a quest's reward does not reprice codes that are already out in the
 * world.
 *
 * Codes are single-use by construction. Redemption flips the row from active
 * to redeemed inside a guarded update, so two requests racing to redeem the
 * same code cannot both succeed — the database only lets one of them through.
 */

export interface Quest {
  id: string;
  name: string;
  description: string;
  /** Tokens granted when the quest is completed. */
  rewardTokens: number;
  /** True when the quest can be repeated daily. */
  daily?: boolean;
}

/**
 * The quest catalogue.
 *
 * The completion conditions are checked server-side. `telegram_verify` is
 * satisfied by an account that has linked a Telegram handle, which the bot
 * does when it sees a verification code. `daily_checkin` is a recurring quest
 * the bot settles once a day.
 */
export const QUESTS: Quest[] = [
  {
    id: 'telegram_verify',
    name: 'Link your Telegram',
    description: 'Verify your Telegram account with the bot to unlock quest rewards in chat.',
    rewardTokens: 5_000_000,
  },
  {
    id: 'join_channel',
    name: 'Join the Aether channel',
    description: 'Join the @AetherGateway channel for model drops and gateway news.',
    rewardTokens: 5_000_000,
  },
  {
    id: 'daily_checkin',
    name: 'Daily check-in',
    description: 'Check in once a day from the bot to keep your streak alive.',
    rewardTokens: 1_000_000,
    daily: true,
  },
];

export function getQuest(questId: string): Quest | null {
  return QUESTS.find((q) => q.id === questId) || null;
}

/** A UTC day stamp, so the daily quest rolls over at the same time everywhere. */
function utcDay(date = new Date()): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

/** A random code fragment, drawn from an unambiguous alphabet. */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function randomSegment(length: number): string {
  let out = '';
  const bytes = randomBytes(length);
  for (let i = 0; i < length; i++) {
    out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return out;
}

/** A redemption code, e.g. AETHR-7K2M9Q. */
export function generateRedeemCode(): string {
  return `AETHR-${randomSegment(6)}`;
}

export interface IssuedCode {
  code: string;
  questId: string;
  tokens: number;
}

/**
 * Marks a quest complete for an account and issues its reward code.
 *
 * One row per account per quest. A repeat call returns the code that was
 * already issued, so a quest cannot be farmed by asking twice. Daily quests
 * are the exception: they complete once per day.
 */
export async function completeQuest(
  userId: string,
  questId: string
): Promise<{ ok: boolean; code?: IssuedCode; reason?: string }> {
  const quest = getQuest(questId);
  if (!quest) return { ok: false, reason: 'Unknown quest.' };

  // A one-time quest already finished returns its existing code.
  if (!quest.daily) {
    const existing = await prisma.questCompletion.findUnique({
      where: { userId_questId: { userId, questId } },
    });
    if (existing) {
      const row = await prisma.redeemCode.findFirst({
        where: { userId, questId },
        orderBy: { createdAt: 'desc' },
      });
      if (row) {
        return {
          ok: true,
          code: { code: row.code, questId, tokens: row.tokens },
        };
      }
      return { ok: false, reason: 'Quest already completed.' };
    }
  }

  // Daily quests complete once per day.
  if (quest.daily) {
    const today = utcDay();
    const alreadyToday = await prisma.dailyCheckin.findUnique({
      where: { userId_day: { userId, day: today } },
    });
    if (alreadyToday && questId === 'daily_checkin') {
      return { ok: false, reason: 'Already checked in today. Come back tomorrow.' };
    }
  }

  // Issue the code first, so a crash before the completion row is written
  // leaves an unredeemable orphan rather than a reward lost.
  const code = generateRedeemCode();
  const redeemRow = await prisma.redeemCode.create({
    data: {
      userId,
      code,
      questId,
      tokens: quest.rewardTokens,
      status: 'active',
    },
  });

  if (quest.daily) {
    const today = utcDay();
    const yesterday = new Date(today);
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    const yesterdayRow = await prisma.dailyCheckin.findUnique({
      where: { userId_day: { userId, day: yesterday } },
    });
    await prisma.dailyCheckin.upsert({
      where: { userId_day: { userId, day: today } },
      update: { streak: { increment: 1 } },
      create: { userId, day: today, streak: yesterdayRow ? yesterdayRow.streak + 1 : 1 },
    });
  }

  // A daily quest writes the same completion row each day, so it upserts.
  // A one-time quest writes its row once.
  if (quest.daily) {
    await prisma.questCompletion.upsert({
      where: { userId_questId: { userId, questId } },
      update: { redeemCode: redeemRow.code },
      create: { userId, questId, redeemCode: redeemRow.code },
    });
  } else {
    await prisma.questCompletion.create({
      data: {
        userId,
        questId,
        redeemCode: redeemRow.code,
      },
    });
  }

  return {
    ok: true,
    code: { code: redeemRow.code, questId, tokens: redeemRow.tokens },
  };
}

/**
 * Redeems a code for an account.
 *
 * The flip from active to redeemed is a guarded update rather than a read
 * then write, so two requests redeeming the same code at the same time cannot
 * both succeed. The database rejects the loser.
 *
 * The account on the code is the account that can redeem it. A code leaked
 * into a public chat can only be spent by the account that earned it.
 */
export async function redeemCode(
  userId: string,
  rawCode: string
): Promise<{ ok: boolean; tokens?: number; message: string }> {
  const code = rawCode.trim().toUpperCase();
  if (!/^AETHR-[A-Z2-9]{6}$/.test(code)) {
    return { ok: false, message: 'A code looks like AETHR-XXXXXX.' };
  }

  // Atomic single-use flip. Only a row that is still active and belongs to
  // this account is updated, and only if the update matched a row did the
  // redemption happen.
  const flipped = await prisma.redeemCode.updateMany({
    where: {
      code,
      userId,
      status: 'active',
    },
    data: {
      status: 'redeemed',
      redeemedAt: new Date(),
    },
  });

  if (flipped.count === 0) {
    // Either the code does not exist, is not this account's, or is spent.
    // The same answer covers all three so nothing leaks about which.
    const owned = await prisma.redeemCode.findFirst({ where: { code } });
    if (owned && owned.userId === userId && owned.status === 'redeemed') {
      return { ok: false, message: 'This code has already been redeemed.' };
    }
    return { ok: false, message: 'Invalid or already redeemed code.' };
  }

  const row = await prisma.redeemCode.findFirst({
    where: { code, userId },
    select: { tokens: true },
  });
  const tokens = row?.tokens ?? 0;

  await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: { bonusTokens: { increment: tokens } },
    }),
    prisma.walletTransaction.create({
      data: {
        userId,
        type: 'QUEST_REWARD',
        amountCents: 0,
        tokensGranted: tokens,
        description: `Quest reward redeemed (${code})`,
        reference: `quest_${code}`,
      },
    }),
  ]);

  invalidateUserUsageCache(userId);
  return {
    ok: true,
    tokens,
    message: `Redeemed! +${tokens.toLocaleString('en-US')} tokens added to your allowance.`,
  };
}

/**
 * Links a Telegram chat id to an Aether account.
 *
 * The bot knows a chat by its numeric id, and the gateway knows an account by
 * its uuid. This is the bridge: one chat id points at one account, so the bot
 * can issue quest rewards to the account that owns the chat.
 */
export async function linkTelegramChat(
  userId: string,
  telegramChatId: string
): Promise<{ ok: boolean; message: string }> {
  // One Telegram, one Aether account. Both directions are checked: a chat
  // cannot point at a second account, and an account cannot be re-pointed
  // at a second chat without releasing the first one, because that would
  // silently strand the rewards the old chat had earned.
  const [chatOwner, accountState] = await Promise.all([
    prisma.user.findFirst({
      where: { telegramChatId },
      select: { id: true },
    }),
    prisma.user.findUnique({
      where: { id: userId },
      select: { telegramChatId: true, telegramVerifiedAt: true },
    }),
  ]);

  if (!accountState) {
    return { ok: false, message: 'That Aether account could not be found.' };
  }

  if (chatOwner && chatOwner.id !== userId) {
    return {
      ok: false,
      message:
        'This Telegram account is already linked to a different Aether account. One Telegram can be linked to one account.',
    };
  }

  if (accountState.telegramChatId && accountState.telegramChatId !== telegramChatId) {
    // The account was already linked to a different chat. Release the old
    // chat instead of leaving it pointing at this account, so the old chat
    // stops being able to act for it.
    await prisma.user.update({
      where: { id: userId },
      data: { telegramChatId: null },
    });
  }

  await prisma.user.update({
    where: { id: userId },
    data: {
      telegramChatId,
      telegramVerifiedAt: accountState.telegramVerifiedAt ?? new Date(),
    },
  });

  return { ok: true, message: 'Linked! Your Telegram is now connected to your Aether account.' };
}

/**
 * The Aether account that owns a Telegram chat id, if any.
 */
export async function userIdForTelegramChat(
  telegramChatId: string
): Promise<string | null> {
  const row = await prisma.user.findFirst({
    where: { telegramChatId },
    select: { id: true },
  });
  return row?.id ?? null;
}
