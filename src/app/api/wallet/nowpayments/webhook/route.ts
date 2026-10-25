import { NextRequest, NextResponse } from 'next/server';
import { processCryptoPaymentWebhook } from '@/lib/gateway/wallet';
import { verifyNowPaymentsSignature } from '@/lib/billing/ipn-signature';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * NOWPayments IPN (Instant Payment Notification) Webhook.
 *
 * Automatically triggered when a crypto transaction completes.
 * Credits user's walletBalanceCents and grants tokens and metered model access.
 *
 * The body is read raw and the signature is checked before the wallet is
 * credited, because this route spends money.
 */
export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();

    const signature = req.headers.get('x-nowpayments-sig');
    if (!verifyNowPaymentsSignature(rawBody, signature)) {
      console.warn('[NOWPayments Webhook] Rejected: bad or missing IPN signature.');
      return NextResponse.json({ error: 'Invalid signature.' }, { status: 401 });
  }

    let body: Record<string, unknown>;
    try {
      body = JSON.parse(rawBody) as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
    }

    const result = await processCryptoPaymentWebhook(body);
    return NextResponse.json({ ok: true, result });
  } catch (err: unknown) {
    console.error('[NOWPayments Webhook Error]', err);
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }
}
