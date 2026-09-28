import { NextRequest, NextResponse } from 'next/server';
import { createHmac, timingSafeEqual } from 'crypto';
import { prisma } from '@/lib/db/prisma';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Stripe webhook receiver.
 *
 * The previous implementation read the body and threw it away, never checking
 * the Stripe signature. It was inert while it was a stub, but the moment anyone
 * filled in plan-upgrade logic on top of it, anyone could POST a forged
 * `checkout.session.completed` event and grant themselves the Pro plan — the
 * plan lookup that everything else trusts.
 *
 * Stripe's signature is now verified with HMAC-SHA256 over
 * `${timestamp}.${rawBody}` and rejected on mismatch or stale timestamp, before
 * any payload is interpreted. Verified with the Web Crypto-free Node path so no
 * extra dependency is required.
 */

const TOLERANCE_SECONDS = 300;

function verifyStripeSignature(rawBody: string, header: string | null, secret: string): boolean {
  if (!header) return false;

  const parts = header.split(',');
  const timestampPart = parts.find((p) => p.startsWith('t='));
  const signatureParts = parts.filter((p) => p.startsWith('v1='));

  if (!timestampPart || signatureParts.length === 0) return false;

  const timestamp = timestampPart.slice(2);
  const expected = createHmac('sha256', secret)
    .update(`${timestamp}.${rawBody}`, 'utf8')
    .digest('hex');

  // Reject replays of a captured, otherwise-valid payload.
  const age = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (!Number.isFinite(age) || age > TOLERANCE_SECONDS) return false;

  const expectedBuf = Buffer.from(expected, 'utf8');

  return signatureParts.some((part) => {
    const provided = Buffer.from(part.slice(3), 'utf8');
    if (provided.length !== expectedBuf.length) return false;
    return timingSafeEqual(provided, expectedBuf);
  });
}

/** Maps a Stripe price id to an internal plan name. */
function planFromPrice(priceId: string | undefined | null): string | null {
  if (!priceId) return null;
  if (priceId === process.env.STRIPE_PRICE_PRO) return 'pro';
  if (priceId === process.env.STRIPE_PRICE_PRO_MONTHLY) return 'pro';
  return null;
}

async function upgradeUserForPrice(userId: string, priceId: string | null | undefined): Promise<void> {
  const plan = planFromPrice(priceId);
  if (!plan || !userId) return;
  await prisma.user.update({ where: { id: userId }, data: { plan } });
}

export async function POST(req: NextRequest) {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!process.env.STRIPE_SECRET_KEY || !webhookSecret) {
    // No Stripe configured: this is a dev/demo deployment. Nothing to verify
    // and nothing to grant, so this is inert rather than bypassable.
    return NextResponse.json({ received: true, mode: 'demo' });
  }

  // The raw body is required verbatim for the signature — a parsed/re-encoded
  // body will not match. Read it before touching anything else.
  const rawBody = await req.text();
  const signature = req.headers.get('stripe-signature');

  if (!verifyStripeSignature(rawBody, signature, webhookSecret)) {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 400 });
  }

  let event: { type?: string; data?: { object?: Record<string, unknown> } };
  try {
    event = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: 'Invalid payload' }, { status: 400 });
  }

  try {
    const object = event.data?.object ?? {};

    switch (event.type) {
      case 'checkout.session.completed': {
        const sessionObj = object as {
          client_reference_id?: string;
          metadata?: { userId?: string };
          mode?: string;
        };
        const userId = sessionObj.client_reference_id || sessionObj.metadata?.userId;
        if (userId) {
          await upgradeUserForPrice(
            userId,
            (object as { price?: { id?: string } }).price?.id ??
              (object as { price_id?: string }).price_id
          );
        }
        break;
      }

      case 'customer.subscription.updated':
      case 'customer.subscription.deleted': {
        const sub = object as {
          customer?: string;
          status?: string;
          metadata?: { userId?: string };
          items?: { data?: { price?: { id?: string } }[] };
        };
        const userId = sub.metadata?.userId;
        if (!userId) break;

        if (event.type === 'customer.subscription.deleted' || sub.status === 'canceled') {
          await prisma.user.update({ where: { id: userId }, data: { plan: 'free' } });
          break;
        }

        const priceId = sub.items?.data?.[0]?.price?.id;
        if (sub.status === 'active' || sub.status === 'trialing') {
          await upgradeUserForPrice(userId, priceId);
        }
        break;
      }

      default:
        // Unhandled event types are acknowledged so Stripe stops retrying them.
        break;
    }

    return NextResponse.json({ received: true });
  } catch (err: unknown) {
    const error = err as Error;
    console.error('[Stripe Webhook] handler failed:', error.message);
    // 500 tells Stripe to retry — the signature was valid, so this is our bug.
    return NextResponse.json({ error: 'Webhook handler failed' }, { status: 500 });
  }
}
