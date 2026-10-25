import { NextRequest, NextResponse } from 'next/server';
import { processSubscriptionWebhook } from '@/lib/billing/subscriptions';
import { verifyNowPaymentsSignature } from '@/lib/billing/ipn-signature';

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
 *
 * The body is read raw and the signature is checked before anything is
 * settled, because this route spends money.
 */
export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();

    const signature = req.headers.get('x-nowpayments-sig');
    if (!verifyNowPaymentsSignature(rawBody, signature)) {
      console.warn('[Subscription Webhook] Rejected: bad or missing IPN signature.');
      return NextResponse.json({ error: 'Invalid signature.' }, { status: 401 });
    }

    let body: Record<string, unknown>;
    try {
      body = JSON.parse(rawBody) as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
    }

    const result = await processSubscriptionWebhook(body);
    return NextResponse.json({ ok: true, result });
  } catch (err: unknown) {
    console.error('[Subscription Webhook Error]', (err as Error).message);
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }
}
