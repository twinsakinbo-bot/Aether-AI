import { NextRequest, NextResponse } from 'next/server';
import { getPlan } from '@/lib/billing/plans';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const planId = typeof body.planId === 'string' ? body.planId : 'pro';
    const plan = getPlan(planId);

    if (!process.env.STRIPE_SECRET_KEY) {
      return NextResponse.json({
        mode: 'demo',
        planId: plan.id,
        message: `Demo mode: ${plan.name} plan activated locally. Add STRIPE_SECRET_KEY for live checkout.`,
      });
    }

    return NextResponse.json(
      { error: 'Stripe checkout is not yet wired. Add STRIPE_PRICE ids to enable it.' },
      { status: 501 }
    );
  } catch (err: unknown) {
    const error = err as Error;
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}