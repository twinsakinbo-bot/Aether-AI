import { NextRequest, NextResponse } from 'next/server';
import { getEntitlements, remainingQuota } from '@/lib/usage/metering';
import { resolveSession } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Returns the caller's own plan entitlements.
 *
 * This used to accept `?userId=` and return that user's entitlements, which
 * leaked plan state and quota for any account whose id was known. Identity now
 * comes from the verified session only; the query parameter is ignored.
 */
export async function GET(req: NextRequest) {
  try {
    const session = await resolveSession(req);
    const entitlements = await getEntitlements(session, session.plan);
    return NextResponse.json({ entitlements: { ...entitlements, remaining: remainingQuota(entitlements) } });
  } catch (err: unknown) {
    const error = err as Error;
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
