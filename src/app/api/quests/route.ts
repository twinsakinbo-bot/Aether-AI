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

  const rateLimit = checkRateLimit(`quests-read:${session.userId}`, 60, 60_000);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: 'Too many requests. Please wait a moment.' },
      { status: 429 }
    );
  }

  try {
    const today = new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00.000Z');
    const yesterday = new Date(today);
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);

    const [completions, codes, dailyToday, dailyYesterday] = await Promise.all([
      prisma.questCompletion.findMany({
        where: { userId: session.userId },
        select: { questId: true, completedAt: true },
      }),
      prisma.redeemCode.findMany({
        where: { userId: session.userId },
        select: { code: true, questId: true, tokens: true, status: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      prisma.dailyCheckin.findUnique({
        where: { userId_day: { userId: session.userId, day: today } },
      }),
      prisma.dailyCheckin.findUnique({
        where: { userId_day: { userId: session.userId, day: yesterday } },
      }),
    ]);

    return NextResponse.json({
      data: {
        quests: QUESTS,
        completions: completions.map((c) => ({
          questId: c.questId,
          completedAt: c.completedAt.toISOString(),
        })),
        codes,
        dailyCheckedInToday: Boolean(dailyToday),
        dailyStreak: dailyToday?.streak ?? dailyYesterday?.streak ?? 0,
      },
    });
  } catch {
    return NextResponse.json({ error: 'Could not load quests right now.' }, { status: 503 });
  }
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

  let parsed: unknown;
  try {
    parsed = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return NextResponse.json({ error: 'Request body must be a JSON object.' }, { status: 400 });
  }
  const body = parsed as { action?: unknown; code?: unknown; questId?: unknown };

  try {
    switch (body.action) {
      case 'complete_quest': {
        const questId = typeof body.questId === 'string' ? body.questId.trim() : '';
        const result = await completeQuest(session.userId, questId, {
          enforcePrerequisites: true,
        });
        if (!result.ok) {
          return NextResponse.json({ error: result.reason }, { status: 400 });
        }
        return NextResponse.json({ data: result.code });
      }
      case 'claim_daily': {
        const completed = await completeQuest(session.userId, 'daily_checkin');
        if (!completed.ok) {
          return NextResponse.json({ error: completed.reason }, { status: 400 });
        }
        if (!completed.code) {
          return NextResponse.json({ data: { alreadyClaimed: true } });
        }
        const redeemed = await redeemCode(session.userId, completed.code.code);
        if (!redeemed.ok) {
          return NextResponse.json({ data: { code: completed.code, alreadyClaimed: false } });
        }
        return NextResponse.json({
          data: { tokens: redeemed.tokens, code: completed.code.code, alreadyClaimed: false },
        });
      }
      case 'redeem_code': {
        const code = typeof body.code === 'string' ? body.code : '';
        const result = await redeemCode(session.userId, code);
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
      { error: 'Quest operation failed. Please try again.' },
      { status: 500 }
    );
  }
}
