import { NextRequest, NextResponse } from 'next/server';
import { createHmac, timingSafeEqual } from 'crypto';
import { prisma } from '@/lib/db/prisma';
import { invalidateUserUsageCache } from '@/lib/gateway/usage';
import { getPlan } from '@/lib/billing/plans';
import { periodEndFrom } from '@/lib/billing/subscriptions';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const TOLERANCE_SECONDS = 300;
const processedStripeEvents = new Set<string>();
const MAX_PROCESSED_EVENTS = 1000;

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
  if (priceId === process.env.STRIPE_PRICE_STARTER) return 'starter';
  if (priceId === process.env.STRIPE_PRICE_BUSINESS) return 'business';
  if (priceId === process.env.STRIPE_PRICE_UNLIMITED) return 'unlimited';
  return null;
}

async function applyUserPlan(
  userId: string,
  plan: string,
  periodEnd?: Date | null
): Promise<void> {
  if (!plan || !userId) return;
  const updated = await prisma.user.updateMany({
    where: { id: userId },
    data: {
      plan,
      ...(periodEnd !== undefined ? { planCurrentPeriodEnd: periodEnd } : {}),
    },
  });
  if (updated.count > 0) {
    invalidateUserUsageCache(userId);
  }
}

export async function POST(req: NextRequest) {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!process.env.STRIPE_SECRET_KEY || !webhookSecret) {
    return NextResponse.json({ received: true, mode: 'demo' });
  }

  const rawBody = await req.text();
  const signature = req.headers.get('stripe-signature');

  if (!verifyStripeSignature(rawBody, signature, webhookSecret)) {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 400 });
  }

  let event: { id?: string; type?: string; data?: { object?: Record<string, unknown> } };
  try {
    const parsed: unknown = JSON.parse(rawBody);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return NextResponse.json({ error: 'Invalid payload' }, { status: 400 });
    }
    event = parsed as { id?: string; type?: string; data?: { object?: Record<string, unknown> } };
  } catch {
    return NextResponse.json({ error: 'Invalid payload' }, { status: 400 });
  }

  if (event.id && processedStripeEvents.has(event.id)) {
    return NextResponse.json({ received: true, duplicate: true });
  }

  try {
    const object = event.data?.object ?? {};

    switch (event.type) {
      case 'checkout.session.completed': {
        const sessionObj = object as {
          client_reference_id?: string;
          payment_status?: string;
          metadata?: { userId?: string; planId?: string; interval?: string };
          price?: { id?: string };
          price_id?: string;
        };
        if (sessionObj.payment_status && sessionObj.payment_status !== 'paid') {
          break;
        }
        const userId = sessionObj.client_reference_id || sessionObj.metadata?.userId;
        const mappedPlan =
          planFromPrice(sessionObj.price?.id ?? sessionObj.price_id) ||
          (sessionObj.metadata?.planId && getPlan(sessionObj.metadata.planId).id !== 'free'
            ? getPlan(sessionObj.metadata.planId).id
            : null);
        if (userId && mappedPlan) {
          const interval = sessionObj.metadata?.interval === 'yearly' ? 'yearly' : 'monthly';
          await applyUserPlan(userId, mappedPlan, periodEndFrom(interval));
        }
        break;
      }

      case 'customer.subscription.updated':
      case 'customer.subscription.deleted': {
        const sub = object as {
          customer?: string;
          status?: string;
          current_period_end?: number;
          metadata?: { userId?: string; planId?: string };
          items?: { data?: { price?: { id?: string } }[] };
        };
        const userId = sub.metadata?.userId;
        if (!userId) break;

        if (
          event.type === 'customer.subscription.deleted' ||
          sub.status === 'canceled' ||
          sub.status === 'unpaid' ||
          sub.status === 'incomplete_expired'
        ) {
          await applyUserPlan(userId, 'free', null);
          break;
        }

        const priceId = sub.items?.data?.[0]?.price?.id;
        const mappedPlan =
          planFromPrice(priceId) ||
          (sub.metadata?.planId && getPlan(sub.metadata.planId).id !== 'free'
            ? getPlan(sub.metadata.planId).id
            : null);
        if ((sub.status === 'active' || sub.status === 'trialing') && mappedPlan) {
          const periodEnd =
            typeof sub.current_period_end === 'number' && Number.isFinite(sub.current_period_end)
              ? new Date(sub.current_period_end * 1000)
              : periodEndFrom('monthly');
          await applyUserPlan(userId, mappedPlan, periodEnd);
        }
        break;
      }

      default:
        break;
    }

    if (event.id) {
      if (processedStripeEvents.size >= MAX_PROCESSED_EVENTS) {
        const first = processedStripeEvents.values().next().value;
        if (first) processedStripeEvents.delete(first);
      }
      processedStripeEvents.add(event.id);
    }

    return NextResponse.json({ received: true });
  } catch (err: unknown) {
    const error = err as Error;
    console.error('[Stripe Webhook] handler failed:', error.message);
    return NextResponse.json({ error: 'Webhook handler failed' }, { status: 500 });
  }
}
