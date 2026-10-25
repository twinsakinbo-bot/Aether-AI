import { NextRequest, NextResponse } from 'next/server';
import { processSubscriptionWebhook } from '@/lib/billing/subscriptions';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * NOWPayments IPN webhook for subscription invoices.
 *
 * NOWPayments calls this when a subscription payment settles. The payment row
 * is found by its order id — the row's own primary key, written before the
 * invoice existed — so the account being upgraded is the account that
 * started the checkout. Applying the plan is idempotent, so a webhook
 * delivered twice does nothing the second time.
 */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Record<string, unknown>;
    const result = await processSubscriptionWebhook(body);
    return NextResponse.json({ ok: true, result });
  } catch (err: unknown) {
    console.error('[Subscription Webhook Error]', (err as Error).message);
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }
}
