import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { resolveSession } from '@/lib/auth/session';
import { checkRateLimit } from '@/lib/security/rate-limiter';
import { QUESTS, completeQuest, redeemCode } from '@/lib/gateway/quests';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Quests and redemption codes.
 *
 * GET returns the quest catalogue and the signed-in account's progress, so
 * the rewards page shows what is available rather than a hardcoded list. POST
 * settles a quest the account has earned, or redeems a code the account
 * holds. Both are server-side: the token value of a quest lives on the code,
 * and a code is spent exactly once no matter how many requests race.
 */
export async function GET(req: NextRequest) {
  const session = await resolveSession(req);
  if (session.isGuest || !session.userId) {
    return NextResponse.json(
      { error: 'Sign in to see your quests.' },
      { status: 401 }
    );
  }

  const completions = await prisma.questCompletion.findMany({
    where: { userId: session.userId },
    select: { questId: true, completedAt: true },
  });
  const codes = await prisma.redeemCode.findMany({
    where: { userId: session.userId },
    select: { code: true, questId: true, tokens: true, status: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });

  const dailyToday = await prisma.dailyCheckin.findUnique({
    where: {
      userId_day: {
        userId: session.userId,
        day: new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00.000Z'),
      },
    },
  });

  return NextResponse.json({
    data: {
      quests: QUESTS,
      completions: completions.map((c) => ({
        questId: c.questId,
        completedAt: c.completedAt.toISOString(),
      })),
      codes,
      dailyCheckedInToday: Boolean(dailyToday),
      dailyStreak: dailyToday?.streak ?? 0,
    },
  });
}

export async function POST(req: NextRequest) {
  const session = await resolveSession(req);
  if (session.isGuest || !session.userId) {
    return NextResponse.json(
      { error: 'Sign in to complete quests and redeem codes.' },
      { status: 401 }
    );
  }

  const rateLimit = checkRateLimit(`quests:${session.userId}`, 20, 60_000);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: 'Too many requests. Please wait a moment.' },
      { status: 429 }
    );
  }

  let body: { action?: string; code?: string; questId?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  try {
    switch (body.action) {
      case 'complete_quest': {
        const result = await completeQuest(session.userId, body.questId || '');
        if (!result.ok) {
          return NextResponse.json({ error: result.reason }, { status: 400 });
        }
        return NextResponse.json({ data: result.code });
      }
      case 'claim_daily': {
        // Complete the check-in and redeem the code it issues in one step,
        // because the site's daily button is a single press. The code path is
        // the same one the Telegram bot walks, so the site and the bot cannot
        // drift apart.
        const completed = await completeQuest(session.userId, 'daily_checkin');
        if (!completed.ok) {
          return NextResponse.json({ error: completed.reason }, { status: 400 });
        }
        if (!completed.code) {
          return NextResponse.json({ data: { alreadyClaimed: true } });
        }
        const redeemed = await redeemCode(session.userId, completed.code.code);
        if (!redeemed.ok) {
          // The quest is done, so the code stays issued and redeemable even
          // if the redeem step could not run right now.
          return NextResponse.json({ data: { code: completed.code, alreadyClaimed: false } });
        }
        return NextResponse.json({
          data: { tokens: redeemed.tokens, code: completed.code.code, alreadyClaimed: false },
        });
      }
      case 'redeem_code': {
        const result = await redeemCode(session.userId, body.code || '');
        if (!result.ok) {
          return NextResponse.json({ error: result.message }, { status: 400 });
        }
        return NextResponse.json({ data: result });
      }
      default:
        return NextResponse.json({ error: 'Unsupported quest action.' }, { status: 400 });
    }
  } catch (err: unknown) {
    console.error('[Quests] failed:', (err as Error).message);
    return NextResponse.json(
      { error: (err as Error).message || 'Quest operation failed.' },
      { status: 500 }
    );
  }
}
