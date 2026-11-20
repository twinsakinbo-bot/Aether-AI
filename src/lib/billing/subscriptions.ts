import crypto from 'crypto';
import { prisma } from '@/lib/db/prisma';
import { getPlan, PLANS } from '@/lib/billing/plans';
import { invalidateUserUsageCache } from '@/lib/gateway/usage';
import { SITE_URL } from '@/lib/config/site';

/**
 * Crypto subscriptions.
 *
 * Card payments are closed on this gateway, and the wallet already knows how
 * to take a crypto payment through NOWPayments. A subscription is the same
 * trade, so it takes the same road: a payment row is created before the user
 * is sent to the invoice, and the IPN webhook settles it.
 *
 * The one difference from a top-up is what the webhook does when the money
 * lands. A top-up credits a balance. A subscription switches the account onto
 * the plan that was bought, and records when the period ends. Both happen in
 * the same transaction, so an account is never half-upgraded.
 */

export function nowPaymentsApiKey(): string {
  return (process.env.NOWPAYMENTS_API_KEY || '').trim();
}

const NOWPAYMENTS_INVOICE_URL = 'https://api.nowpayments.io/v1/invoice';

export type BillingInterval = 'monthly' | 'yearly';

export interface SubscriptionInvoice {
  invoiceUrl: string;
  invoiceId: string;
  paymentId: string;
}

/** What a plan costs for a billing interval, in cents. */
export function priceCentsFor(planId: string, interval: BillingInterval): number {
  const plan = getPlan(planId);
  const dollars = interval === 'yearly' ? plan.yearlyPrice : plan.price;
  return Math.round(dollars * 100);
}

/** How long a paid period runs, from the moment it is paid. */
export function periodEndFrom(interval: BillingInterval, from = new Date()): Date {
  const end = new Date(from);
  if (interval === 'yearly') {
    end.setUTCFullYear(end.getUTCFullYear() + 1);
  } else {
    end.setUTCMonth(end.getUTCMonth() + 1);
  }
  return end;
}

/**
 * Creates a NOWPayments invoice for a plan and records the pending payment.
 *
 * The payment row is written first and its id becomes the order id, so the
 * webhook can find the payment by primary key. No webhook can credit the
 * wrong account, because the account link is a foreign key written before the
 * invoice exists.
 */
export async function createSubscriptionInvoice(
  userId: string,
  planId: string,
  interval: BillingInterval,
  originUrl?: string
): Promise<SubscriptionInvoice> {
  const plan = getPlan(planId);
  if (plan.id === 'free') {
    throw new Error('The free plan is not for sale.');
  }
  if (!PLANS.some((p) => p.id === plan.id)) {
    throw new Error('Unknown plan.');
  }

  const amountCents = priceCentsFor(plan.id, interval);
  if (amountCents <= 0) {
    throw new Error('This plan has no price to pay.');
  }

  const apiKey = nowPaymentsApiKey();
  if (!apiKey) {
    throw new Error('Crypto billing is not configured on this deployment.');
  }

  // Use a unique temporary orderId so concurrent checkouts never collide on
  // the unique constraint before updating to `sub_<id>`.
  const payment = await prisma.subscriptionPayment.create({
    data: {
      userId,
      planId: plan.id,
      billingInterval: interval,
      amountCents,
      orderId: `pending_${crypto.randomUUID()}`,
      status: 'pending',
    },
  });

  const orderId = `sub_${payment.id}`;
  await prisma.subscriptionPayment.update({
    where: { id: payment.id },
    data: { orderId },
  });

  const base = (originUrl || SITE_URL).replace(/\/$/, '');

  const response = await fetch(NOWPAYMENTS_INVOICE_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
    },
    body: JSON.stringify({
      price_amount: amountCents / 100,
      price_currency: 'usd',
      order_id: orderId,
      order_description: `Aether Gateway ${plan.name} plan (${interval}) - ${payment.id}`,
      ipn_callback_url: `${base}/api/billing/subscription/webhook`,
      success_url: `${base}/dashboard?payment=success`,
      cancel_url: `${base}/pricing?payment=cancel`,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    console.error('[Subscriptions] NOWPayments invoice error:', response.status, errorText.slice(0, 300));
    await prisma.subscriptionPayment.update({
      where: { id: payment.id },
      data: { status: 'failed' },
    }).catch(() => undefined);
    throw new Error('Failed to create crypto invoice. Please try again.');
  }

  const data = (await response.json()) as { invoice_url?: string; id?: string | number };
  if (!data.invoice_url) {
    await prisma.subscriptionPayment.update({
      where: { id: payment.id },
      data: { status: 'failed' },
    }).catch(() => undefined);
    throw new Error('Payment provider did not return an invoice URL.');
  }

  const invoiceId = String(data.id);
  await prisma.subscriptionPayment.update({
    where: { id: payment.id },
    data: { invoiceId, status: 'pending' },
  });

  return {
    invoiceUrl: data.invoice_url,
    invoiceId,
    paymentId: payment.id,
  };
}

/**
 * Applies a paid subscription to an account.
 *
 * Called from the webhook when NOWPayments reports the money landed, and from
 * the redemption path when an admin-code covers a plan. Extending from today
 * would let an account pay twice for the same month, so a renewal extends the
 * existing period instead of starting a fresh clock.
 */
export async function activateSubscription(input: {
  userId: string;
  planId: string;
  interval: BillingInterval;
  reference: string;
  description: string;
}): Promise<void> {
  const plan = getPlan(input.planId);
  const now = new Date();

  const user = await prisma.user.findUnique({
    where: { id: input.userId },
    select: { planCurrentPeriodEnd: true, plan: true },
  });

  // A renewal extends the period that is still running. A new subscription,
  // or one that lapsed, starts from now.
  const currentEnd = user?.planCurrentPeriodEnd;
  const from =
    currentEnd && currentEnd > now && user?.plan === plan.id ? currentEnd : now;

  await prisma.$transaction([
    prisma.user.update({
      where: { id: input.userId },
      data: {
        plan: plan.id,
        planCurrentPeriodEnd: periodEndFrom(input.interval, from),
      },
    }),
    prisma.walletTransaction.create({
      data: {
        userId: input.userId,
        type: 'SUBSCRIPTION',
        amountCents: 0,
        tokensGranted: 0,
        description: input.description,
        reference: input.reference,
      },
    }),
  ]);

  invalidateUserUsageCache(input.userId);
}

/** What the IPN webhook reports, in the fields it reports them. */
interface IpnPayload {
  payment_status?: string;
  payment_id?: string | number;
  invoice_id?: string | number;
  order_id?: string;
  pay_currency?: string;
  pay_amount?: number;
  price_amount?: number;
  price_currency?: string;
}

/**
 * Processes a NOWPayments IPN callback for a subscription invoice.
 *
 * The payment is matched by its order id, which is the payment row's own id,
 * so the account being credited is the account that started the checkout.
 * Settlement uses an atomic `pending -> paid` transition so concurrent or
 * replayed webhooks can never double-extend a subscription.
 */
export async function processSubscriptionWebhook(
  payload: Record<string, unknown>
): Promise<{ handled: boolean; status?: string }> {
  const ipn = payload as IpnPayload;
  const status = String(ipn.payment_status || '').toLowerCase();
  const orderId = String(ipn.order_id || '');

  if (!orderId.startsWith('sub_')) {
    return { handled: false };
  }

  const payment = await prisma.subscriptionPayment.findFirst({
    where: { orderId },
  });
  if (!payment) {
    console.warn('[Subscription Webhook] No payment row for order:', orderId);
    return { handled: false };
  }

  // Never let an out-of-order expired/failed IPN revert a settled payment and
  // re-open it for replay. A refund on a paid payment revokes the plan.
  if (payment.status === 'paid') {
    if (status === 'refunded') {
      await prisma.$transaction([
        prisma.subscriptionPayment.update({
          where: { id: payment.id },
          data: { status: 'refunded' },
        }),
        prisma.user.update({
          where: { id: payment.userId },
          data: { plan: 'free', planCurrentPeriodEnd: null },
        }),
      ]);
      invalidateUserUsageCache(payment.userId);
      return { handled: true, status: 'refunded' };
    }
    if (status === 'finished' || status === 'confirmed') {
      return { handled: true, status: 'already_paid' };
    }
    return { handled: true, status: 'already_paid' };
  }

  // Terminal failure states close a pending attempt out.
  if (['expired', 'failed', 'refunded'].includes(status)) {
    await prisma.subscriptionPayment.update({
      where: { id: payment.id },
      data: { status: status === 'refunded' ? 'refunded' : 'expired' },
    }).catch(() => undefined);
    return { handled: true, status };
  }

  if (status !== 'finished' && status !== 'confirmed') {
    return { handled: true, status };
  }

  // Reject currency or amount mismatches when reported by the processor.
  if (
    typeof ipn.price_currency === 'string' &&
    ipn.price_currency.trim() &&
    ipn.price_currency.trim().toLowerCase() !== 'usd'
  ) {
    return { handled: false, status: 'invalid_currency' };
  }
  if (
    ipn.price_amount !== undefined &&
    payment.amountCents > 0 &&
    (!Number.isFinite(Number(ipn.price_amount)) ||
      Number(ipn.price_amount) < (payment.amountCents / 100) * 0.99)
  ) {
    return { handled: false, status: 'amount_mismatch' };
  }

  const payCurrency = String(ipn.pay_currency || 'crypto').toUpperCase();
  const payAmount = Number.isFinite(Number(ipn.pay_amount)) ? Number(ipn.pay_amount) : null;
  const plan = getPlan(payment.planId);
  const interval: BillingInterval = payment.billingInterval === 'yearly' ? 'yearly' : 'monthly';
  const now = new Date();

  const settled = await prisma.$transaction(async (tx) => {
    const db = (tx ?? prisma) as typeof prisma;
    const claimed = await db.subscriptionPayment.updateMany({
      where: { id: payment.id, status: 'pending' },
      data: { status: 'paid', payCurrency, payAmount },
    });
    if (claimed.count === 0) {
      return false;
    }

    const user = await db.user.findUnique({
      where: { id: payment.userId },
      select: { planCurrentPeriodEnd: true, plan: true },
    });
    const currentEnd = user?.planCurrentPeriodEnd;
    const from =
      currentEnd && currentEnd > now && user?.plan === plan.id ? currentEnd : now;

    await db.user.update({
      where: { id: payment.userId },
      data: {
        plan: plan.id,
        planCurrentPeriodEnd: periodEndFrom(interval, from),
      },
    });
    await db.walletTransaction.create({
      data: {
        userId: payment.userId,
        type: 'SUBSCRIPTION',
        amountCents: 0,
        tokensGranted: 0,
        description: `${payment.planId} plan (${payment.billingInterval}) paid in ${payCurrency}`,
        reference: `sub_${payment.id}`,
      },
    });
    return true;
  });

  if (!settled) {
    return { handled: true, status: 'already_paid' };
  }

  invalidateUserUsageCache(payment.userId);
  return { handled: true, status: 'paid' };
}
