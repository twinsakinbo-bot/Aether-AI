import { NextRequest, NextResponse } from 'next/server';
import { resolveSession } from '@/lib/auth/session';
import { getQuota, getDailyUsage, getRecentRequests } from '@/lib/gateway/usage';
import { checkRateLimit } from '@/lib/security/rate-limiter';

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

  const rateLimit = checkRateLimit(`usage:${session.userId}`, 60, 60_000);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: 'Too many usage requests. Please wait a moment.' },
      { status: 429, headers: { 'Retry-After': String(rateLimit.resetSeconds) } }
    );
  }

  const rawDays = Number.parseInt(req.nextUrl.searchParams.get('days') || '30', 10);
  const rawLimit = Number.parseInt(req.nextUrl.searchParams.get('limit') || '50', 10);
  const days = Math.min(365, Math.max(1, Number.isFinite(rawDays) ? rawDays : 30));
  const limit = Math.min(200, Math.max(1, Number.isFinite(rawLimit) ? rawLimit : 50));

  try {
    const [quota, daily, requests] = await Promise.all([
      getQuota(session.userId, session.plan || 'free'),
      getDailyUsage(session.userId, days),
      getRecentRequests(session.userId, limit),
    ]);

    return NextResponse.json({
      data: {
        quota,
        daily,
        requests,
      },
    });
  } catch {
    return NextResponse.json(
      { error: 'Usage data is temporarily unavailable.' },
      { status: 503 }
    );
  }
}
