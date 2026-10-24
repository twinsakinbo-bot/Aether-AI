import { NextRequest, NextResponse } from 'next/server';
import { processCryptoPaymentWebhook } from '@/lib/gateway/wallet';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * NOWPayments IPN (Instant Payment Notification) Webhook.
 *
 * Automatically triggered when a crypto transaction completes.
 * Credits user's walletBalanceCents and grants tokens and metered model access.
 */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Record<string, unknown>;
    const result = await processCryptoPaymentWebhook(body);
    return NextResponse.json({ ok: true, result });
  } catch (err: unknown) {
    console.error('[NOWPayments Webhook Error]', err);
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }
}
