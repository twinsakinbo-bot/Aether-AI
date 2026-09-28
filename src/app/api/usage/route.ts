import { NextRequest, NextResponse } from 'next/server';
import { getEntitlements } from '@/lib/usage/metering';
import { getUserById } from '@/lib/auth/server-user';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get('userId');

    let plan = 'free';
    if (userId) {
      const user = await getUserById(userId);
      if (user) plan = user.plan;
    }

    const entitlements = await getEntitlements(userId, plan);
    return NextResponse.json({ entitlements });
  } catch (err: unknown) {
    const error = err as Error;
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}