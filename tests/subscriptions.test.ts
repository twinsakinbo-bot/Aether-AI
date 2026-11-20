import { describe, it, expect, vi, beforeEach } from 'vitest';

const prismaMock = vi.hoisted(() => ({
  subscriptionPayment: {
    create: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
    findFirst: vi.fn(),
  },
  user: {
    findUnique: vi.fn(),
    update: vi.fn(),
  },
  walletTransaction: {
    create: vi.fn(),
  },
  $transaction: vi.fn(),
}));

vi.mock('@/lib/db/prisma', () => ({ prisma: prismaMock }));
vi.mock('@/lib/gateway/usage', () => ({ invalidateUserUsageCache: vi.fn() }));

const fetchMock = vi.fn();
vi.stubGlobal('fetch', fetchMock);

vi.mock('@/lib/billing/plans', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/billing/plans')>();
  return { ...original };
});

import {
  priceCentsFor,
  periodEndFrom,
  createSubscriptionInvoice,
  processSubscriptionWebhook,
  activateSubscription,
} from '@/lib/billing/subscriptions';

/**
 * Crypto subscriptions.
 *
 * The money path has three properties that must hold or the gateway pays for
 * something nobody bought: the webhook must credit the account that started
 * the checkout (not whoever sent the webhook), a delivered-twice webhook
 * must not double-activate, and a renewal must extend the running period
 * rather than restart the clock.
 */

const USER = 'user-1';

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('NOWPAYMENTS_API_KEY', 'test-nowpayments-key');
  prismaMock.subscriptionPayment.updateMany.mockResolvedValue({ count: 1 });
  prismaMock.$transaction.mockImplementation(async (ops: unknown) =>
    Array.isArray(ops) ? Promise.all(ops) : (ops as (tx: unknown) => unknown)(prismaMock)
  );
});

describe('pricing', () => {
  it('prices a monthly plan from the catalogue', () => {
    expect(priceCentsFor('pro', 'monthly')).toBe(500);
  });

  it('prices a yearly plan at ten months, two free', () => {
    expect(priceCentsFor('pro', 'yearly')).toBe(5000);
  });

  it('the free plan costs nothing and cannot be invoiced', async () => {
    await expect(createSubscriptionInvoice(USER, 'free', 'monthly')).rejects.toThrow();
  });

  it('an unknown plan cannot be invoiced', async () => {
    await expect(createSubscriptionInvoice(USER, 'plan-that-never-was', 'monthly')).rejects.toThrow();
  });
});

describe('period arithmetic', () => {
  it('a monthly period ends one month out', () => {
    const start = new Date('2026-03-15T00:00:00.000Z');
    const end = periodEndFrom('monthly', start);
    expect(end.toISOString()).toBe('2026-04-15T00:00:00.000Z');
  });

  it('a yearly period ends one year out', () => {
    const start = new Date('2026-03-15T00:00:00.000Z');
    const end = periodEndFrom('yearly', start);
    expect(end.toISOString()).toBe('2027-03-15T00:00:00.000Z');
  });
});

describe('creating a subscription invoice', () => {
  it('writes the payment row before the invoice exists', async () => {
    prismaMock.subscriptionPayment.create.mockImplementation(async (args: { data: { id?: string } }) => ({
      id: 'pay-1',
      ...args.data,
    }));
    prismaMock.subscriptionPayment.update.mockImplementation(async (args: { data: object }) => ({
      ...args.data,
    }));
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ invoice_url: 'https://pay.example/i', id: 'inv-1' }),
    });

    const invoice = await createSubscriptionInvoice(USER, 'pro', 'monthly', 'https://site.test');

    expect(invoice.invoiceUrl).toBe('https://pay.example/i');
    expect(invoice.paymentId).toBe('pay-1');

    // The row is created first...
    expect(prismaMock.subscriptionPayment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ userId: USER, planId: 'pro', amountCents: 500 }),
      })
    );
    // ...then the order id is the row's own id, which is the webhook's key.
    expect(prismaMock.subscriptionPayment.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'pay-1' }, data: { orderId: 'sub_pay-1' } })
    );
    // ...and the invoice points at the subscription webhook.
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.order_id).toBe('sub_pay-1');
    expect(body.ipn_callback_url).toContain('/api/billing/subscription/webhook');
  });

  it('marks the payment failed when the invoice call fails', async () => {
    prismaMock.subscriptionPayment.create.mockImplementation(async (args: { data: object }) => ({
      id: 'pay-2',
      ...args.data,
    }));
    prismaMock.subscriptionPayment.update.mockResolvedValue({});
    fetchMock.mockResolvedValue({ ok: false, text: async () => 'boom' });

    await expect(createSubscriptionInvoice(USER, 'pro', 'monthly')).rejects.toThrow();
    expect(prismaMock.subscriptionPayment.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: 'failed' } })
    );
  });
});

describe('the webhook settles a payment', () => {
  it('activates the plan when the payment is finished', async () => {
    prismaMock.subscriptionPayment.findFirst.mockResolvedValue({
      id: 'pay-3',
      userId: USER,
      planId: 'pro',
      billingInterval: 'monthly',
      status: 'pending',
    });
    prismaMock.user.findUnique.mockResolvedValue({ plan: 'free', planCurrentPeriodEnd: null });
    prismaMock.user.update.mockResolvedValue({});
    prismaMock.walletTransaction.create.mockResolvedValue({});

    const result = await processSubscriptionWebhook({
      payment_status: 'finished',
      order_id: 'sub_pay-3',
      payment_id: 'np-777',
      pay_currency: 'usdt',
      pay_amount: 5.01,
    });

    expect(result.handled).toBe(true);
    expect(result.status).toBe('paid');

    const userUpdate = prismaMock.user.update.mock.calls[0][0];
    expect(userUpdate.where).toEqual({ id: USER });
    expect(userUpdate.data.plan).toBe('pro');
    expect(userUpdate.data.planCurrentPeriodEnd).toBeInstanceOf(Date);
  });

  it('ignores an IPN that is not about a subscription order', async () => {
    const result = await processSubscriptionWebhook({
      payment_status: 'finished',
      order_id: 'aether_abc123_456', // a wallet top-up, not a subscription
    });
    expect(result.handled).toBe(false);
  });

  it('does not activate twice when the same IPN is delivered twice', async () => {
    prismaMock.subscriptionPayment.findFirst.mockResolvedValue({
      id: 'pay-4',
      userId: USER,
      planId: 'pro',
      billingInterval: 'monthly',
      status: 'paid', // already settled by the first delivery
    });

    const result = await processSubscriptionWebhook({
      payment_status: 'finished',
      order_id: 'sub_pay-4',
    });

    expect(result.status).toBe('already_paid');
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it('does nothing on a non-terminal status', async () => {
    prismaMock.subscriptionPayment.findFirst.mockResolvedValue({
      id: 'pay-5',
      userId: USER,
      planId: 'pro',
      billingInterval: 'monthly',
      status: 'pending',
    });

    const result = await processSubscriptionWebhook({
      payment_status: 'waiting',
      order_id: 'sub_pay-5',
    });

    expect(result.status).toBe('waiting');
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it('closes the attempt on a refunded or failed payment', async () => {
    prismaMock.subscriptionPayment.findFirst.mockResolvedValue({
      id: 'pay-6',
      userId: USER,
      planId: 'pro',
      billingInterval: 'monthly',
      status: 'pending',
    });

    const result = await processSubscriptionWebhook({
      payment_status: 'refunded',
      order_id: 'sub_pay-6',
    });

    expect(result.status).toBe('refunded');
    expect(prismaMock.subscriptionPayment.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: 'refunded' } })
    );
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it('does not crash on an order id with no payment row', async () => {
    prismaMock.subscriptionPayment.findFirst.mockResolvedValue(null);
    const result = await processSubscriptionWebhook({
      payment_status: 'finished',
      order_id: 'sub_nope',
    });
    expect(result.handled).toBe(false);
  });
});

describe('renewals extend the running period', () => {
  it('a renewal of the same plan extends from the current period end', async () => {
    const future = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
    prismaMock.user.findUnique.mockResolvedValue({
      plan: 'pro',
      planCurrentPeriodEnd: future,
    });
    prismaMock.user.update.mockResolvedValue({});
    prismaMock.walletTransaction.create.mockResolvedValue({});

    await activateSubscription({
      userId: USER,
      planId: 'pro',
      interval: 'monthly',
      reference: 'sub_test',
      description: 'renewal',
    });

    const data = prismaMock.user.update.mock.calls[0][0].data;
    const expected = periodEndFrom('monthly', future);
    expect(data.planCurrentPeriodEnd.toISOString()).toBe(expected.toISOString());
  });

  it('a lapsed or changed plan starts a fresh period', async () => {
    const past = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);
    prismaMock.user.findUnique.mockResolvedValue({
      plan: 'pro',
      planCurrentPeriodEnd: past,
    });
    prismaMock.user.update.mockResolvedValue({});
    prismaMock.walletTransaction.create.mockResolvedValue({});

    await activateSubscription({
      userId: USER,
      planId: 'business',
      interval: 'monthly',
      reference: 'sub_test2',
      description: 'upgrade',
    });

    const data = prismaMock.user.update.mock.calls[0][0].data;
    const expected = periodEndFrom('monthly', new Date());
    expect(Math.abs(data.planCurrentPeriodEnd.getTime() - expected.getTime())).toBeLessThan(5000);
  });
});
