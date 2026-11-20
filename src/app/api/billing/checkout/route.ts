import { NextRequest, NextResponse } from 'next/server';
import { getPlan } from '@/lib/billing/plans';
import { createSubscriptionInvoice, BillingInterval } from '@/lib/billing/subscriptions';
import { guardExpensiveRequest } from '@/lib/security/request-guard';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Subscription checkout.
 *
 * Card payments are closed on this gateway, and the wallet already takes
 * crypto through NOWPayments, so a subscription buys the same way: the
 * account asks for an invoice, is sent to NOWPayments to pay it, and the IPN
 * webhook activates the plan when the money lands. The payment row is written
 * before the invoice is created, so the webhook can find the account by
 * foreign key instead of by parsing a description.
 */
export async function POST(req: NextRequest) {
  try {
    const guard = await guardExpensiveRequest(req, {
      label: 'checkout',
      limit: 5,
      windowMs: 300_000,
      enforceQuota: false,
      requireAuth: true,
    });
    if (!guard.ok) return guard.response;

    const { session } = guard.result;
    if (session.isGuest || !session.userId) {
      return NextResponse.json(
        { error: 'Sign in to start a subscription.' },
        { status: 401 }
      );
    }

    const rawBody: unknown = await req.json().catch(() => ({}));
    const body =
      rawBody && typeof rawBody === 'object' && !Array.isArray(rawBody)
        ? (rawBody as Record<string, unknown>)
        : {};
    const planId = typeof body.planId === 'string' ? body.planId : 'pro';
    const interval: BillingInterval =
      body.interval === 'yearly' ? 'yearly' : 'monthly';
    const plan = getPlan(planId);

    if (plan.id === 'free') {
      return NextResponse.json(
        { error: 'Cannot start checkout for the free plan.' },
        { status: 400 }
      );
    }

    // Never derive webhook or redirect URLs from client-controlled Origin headers.
    const invoice = await createSubscriptionInvoice(
      session.userId,
      plan.id,
      interval
    );

    return NextResponse.json({
      data: {
        invoiceUrl: invoice.invoiceUrl,
        invoiceId: invoice.invoiceId,
        paymentId: invoice.paymentId,
        planId: plan.id,
        interval,
      },
    });
  } catch (err: unknown) {
    console.error('[Checkout] failed:', (err as Error).message);
    return NextResponse.json(
      { error: 'Checkout is temporarily unavailable. Please try again.' },
      { status: 500 }
    );
  }
}
