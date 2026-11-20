import { NextRequest, NextResponse } from 'next/server';
import { processSubscriptionWebhook } from '@/lib/billing/subscriptions';
import { ipnSignatureRequired, verifyNowPaymentsSignature } from '@/lib/billing/ipn-signature';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * NOWPayments IPN webhook for subscription invoices.
 */
export async function POST(req: NextRequest) {
  try {
    if (!ipnSignatureRequired()) {
      return NextResponse.json({ error: 'Webhook verification is not configured.' }, { status: 503 });
    }

    const rawBody = await req.text();

    const signature = req.headers.get('x-nowpayments-sig');
    if (!verifyNowPaymentsSignature(rawBody, signature)) {
      console.warn('[Subscription Webhook] Rejected: bad or missing IPN signature.');
      return NextResponse.json({ error: 'Invalid signature.' }, { status: 401 });
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return NextResponse.json({ error: 'Invalid payload.' }, { status: 400 });
    }

    const result = await processSubscriptionWebhook(parsed as Record<string, unknown>);
    return NextResponse.json({ ok: true, result });
  } catch (err: unknown) {
    console.error('[Subscription Webhook Error]', (err as Error).message);
    return NextResponse.json({ error: 'Webhook processing failed.' }, { status: 500 });
  }
}
