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
  questId: string,
  options?: { enforcePrerequisites?: boolean }
): Promise<{ ok: boolean; code?: IssuedCode; reason?: string }> {
  const quest = getQuest(questId);
  if (!quest) return { ok: false, reason: 'Unknown quest.' };

  if (options?.enforcePrerequisites && !quest.daily) {
    if (questId === 'join_channel') {
      return {
        ok: false,
        reason: 'Join @AetherGateway and verify via @Aether_AI_Gateway_Bot to claim this quest.',
      };
    }
    if (questId === 'telegram_verify') {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { telegramVerifiedAt: true, telegramChatId: true },
      });
      if (!user?.telegramVerifiedAt || !user?.telegramChatId) {
        return {
          ok: false,
          reason: 'Verify your Telegram account with @Aether_AI_Gateway_Bot first.',
        };
      }
    }
  }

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

  // Compute UTC day once so crossing midnight mid-request cannot drift.
  const today = utcDay();

  // Daily quests complete once per day.
  if (quest.daily) {
    const alreadyToday = await prisma.dailyCheckin.findUnique({
      where: { userId_day: { userId, day: today } },
    });
    if (alreadyToday && questId === 'daily_checkin') {
      return { ok: false, reason: 'Already checked in today. Come back tomorrow.' };
    }
  }

  const code = generateRedeemCode();

  try {
    const redeemRow = await prisma.$transaction(async (tx) => {
      const db = (tx ?? prisma) as typeof prisma;

      if (quest.daily) {
        // Re-check inside transaction and use create (when available) or upsert
        // so concurrent daily check-in requests cannot mint multiple codes.
        const existingToday = await db.dailyCheckin.findUnique({
          where: { userId_day: { userId, day: today } },
        });
        if (existingToday && questId === 'daily_checkin') {
          return null;
        }
        const yesterday = new Date(today);
        yesterday.setUTCDate(yesterday.getUTCDate() - 1);
        const yesterdayRow = await db.dailyCheckin.findUnique({
          where: { userId_day: { userId, day: yesterday } },
        });
        const nextStreak = yesterdayRow ? yesterdayRow.streak + 1 : 1;
        await db.dailyCheckin.upsert({
          where: { userId_day: { userId, day: today } },
          update: { streak: nextStreak },
          create: { userId, day: today, streak: nextStreak },
        });
      } else {
        // Insert one-time completion row FIRST so unique constraint (userId, questId)
        // atomically rejects concurrent duplicates before any RedeemCode exists.
        await db.questCompletion.create({
          data: {
            userId,
            questId,
            redeemCode: code,
          },
        });
      }

      const createdCode = await db.redeemCode.create({
        data: {
          userId,
          code,
          questId,
          tokens: quest.rewardTokens,
          status: 'active',
        },
      });

      if (quest.daily) {
        await db.questCompletion.upsert({
          where: { userId_questId: { userId, questId } },
          update: { redeemCode: createdCode.code },
          create: { userId, questId, redeemCode: createdCode.code },
        });
      }

      return createdCode;
    });

    if (!redeemRow) {
      return { ok: false, reason: 'Already checked in today. Come back tomorrow.' };
    }

    return {
      ok: true,
      code: { code: redeemRow.code, questId, tokens: redeemRow.tokens },
    };
  } catch (err: unknown) {
    const prismaCode = (err as { code?: string })?.code;
    if (prismaCode === 'P2002') {
      if (quest.daily) {
        return { ok: false, reason: 'Already checked in today. Come back tomorrow.' };
      }
      const existingCode = await prisma.redeemCode.findFirst({
        where: { userId, questId },
        orderBy: { createdAt: 'desc' },
      });
      if (existingCode) {
        return {
          ok: true,
          code: { code: existingCode.code, questId, tokens: existingCode.tokens },
        };
      }
      return { ok: false, reason: 'Quest already completed.' };
    }
    throw err;
  }
}

/**
 * Redeems a code for an account.
 *
 * The flip from active to redeemed and the bonus token credit run inside a
 * single transaction, so two racing requests cannot both succeed and a failed
 * credit can never burn a valid code.
 */
export async function redeemCode(
  userId: string,
  rawCode: string
): Promise<{ ok: boolean; tokens?: number; message: string }> {
  const code = rawCode.trim().toUpperCase();
  if (!/^AETHR-[A-Z2-9]{6}$/.test(code)) {
    return { ok: false, message: 'A code looks like AETHR-XXXXXX.' };
  }

  const outcome = await prisma.$transaction(async (tx) => {
    const db = (tx ?? prisma) as typeof prisma;
    const flipped = await db.redeemCode.updateMany({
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
      return { credited: false as const, tokens: 0 };
    }

    const row = await db.redeemCode.findFirst({
      where: { code, userId },
      select: { tokens: true },
    });
    const tokens = row?.tokens ?? 0;

    await db.user.update({
      where: { id: userId },
      data: { bonusTokens: { increment: tokens } },
    });
    await db.walletTransaction.create({
      data: {
        userId,
        type: 'QUEST_REWARD',
        amountCents: 0,
        tokensGranted: tokens,
        description: `Quest reward redeemed (${code})`,
        reference: `quest_${code}`,
      },
    });

    return { credited: true as const, tokens };
  });

  if (!outcome.credited) {
    const owned = await prisma.redeemCode.findFirst({ where: { code } });
    if (owned && owned.userId === userId && owned.status === 'redeemed') {
      return { ok: false, message: 'This code has already been redeemed.' };
    }
    return { ok: false, message: 'Invalid or already redeemed code.' };
  }

  invalidateUserUsageCache(userId);
  return {
    ok: true,
    tokens: outcome.tokens,
    message: `Redeemed! +${outcome.tokens.toLocaleString('en-US')} tokens added to your allowance.`,
  };
}

/**
 * Links a Telegram chat id to an Aether account.
 */
export async function linkTelegramChat(
  userId: string,
  telegramChatId: string
): Promise<{ ok: boolean; message: string }> {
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

  try {
    await prisma.$transaction(async (tx) => {
      const db = (tx ?? prisma) as typeof prisma;
      if (accountState.telegramChatId && accountState.telegramChatId !== telegramChatId) {
        await db.user.update({
          where: { id: userId },
          data: { telegramChatId: null },
        });
      }

      await db.user.update({
        where: { id: userId },
        data: {
          telegramChatId,
          telegramVerifiedAt: accountState.telegramVerifiedAt ?? new Date(),
        },
      });
    });
  } catch (err: unknown) {
    if ((err as { code?: string })?.code === 'P2002') {
      return {
        ok: false,
        message:
          'This Telegram account is already linked to a different Aether account. One Telegram can be linked to one account.',
      };
    }
    throw err;
  }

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
