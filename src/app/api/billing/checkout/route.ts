import { NextRequest, NextResponse } from 'next/server';
import { getPlan } from '@/lib/billing/plans';
import { guardExpensiveRequest } from '@/lib/security/request-guard';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    // Checkout is the entry point to paid state. It requires an authenticated
    // account so a plan can never be attached to an anonymous session, and is
    // rate limited so the billing path cannot be used to hammer Stripe once it
    // is wired up.
    const guard = await guardExpensiveRequest(req, {
      label: 'checkout',
      limit: 5,
      windowMs: 300_000,
      enforceQuota: false,
      requireAuth: true,
    });
    if (!guard.ok) return guard.response;

    const body = await req.json().catch(() => ({}));
    const planId = typeof body.planId === 'string' ? body.planId : 'pro';
    const plan = getPlan(planId);

    if (plan.id === 'free') {
      return NextResponse.json(
        { error: 'Cannot start checkout for the free plan.' },
        { status: 400 }
      );
    }

    if (!process.env.STRIPE_SECRET_KEY) {
      return NextResponse.json({
        mode: 'demo',
        planId: plan.id,
        message: `Demo mode: ${plan.name} plan selected. Add STRIPE_SECRET_KEY for live checkout.`,
      });
    }

    return NextResponse.json(
      { error: 'Stripe checkout is not yet wired. Add STRIPE_PRICE ids to enable it.' },
      { status: 501 }
    );
  } catch (err: unknown) {
    console.error('[Checkout] failed:', (err as Error).message);
    return NextResponse.json({ error: 'Checkout is unavailable.' }, { status: 500 });
  }
}
