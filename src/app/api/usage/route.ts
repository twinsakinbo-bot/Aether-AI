import { NextRequest, NextResponse } from 'next/server';
import { resolveSession } from '@/lib/auth/session';
import { getQuota, getDailyUsage, getRecentRequests } from '@/lib/gateway/usage';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * The caller's usage: how much of the plan's allowance is gone, the daily
 * token history, and the most recent requests.
 */
export async function GET(req: NextRequest) {
  const session = await resolveSession(req);
  if (session.isGuest || !session.userId) {
    return NextResponse.json({ error: 'Sign in to see your usage.' }, { status: 401 });
  }

  const days = Number.parseInt(req.nextUrl.searchParams.get('days') || '30', 10);
  const limit = Number.parseInt(req.nextUrl.searchParams.get('limit') || '50', 10);

  const [quota, daily, requests] = await Promise.all([
    getQuota(session.userId, session.plan || 'free'),
    getDailyUsage(session.userId, Number.isFinite(days) ? days : 30),
    getRecentRequests(session.userId, Number.isFinite(limit) ? limit : 50),
  ]);

  return NextResponse.json({
    data: {
      quota,
      daily,
      requests,
    },
  });
}
