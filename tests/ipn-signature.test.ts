import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createHmac } from 'crypto';

/**
 * NOWPayments IPN signature verification.
 *
 * This is the gate in front of both money webhooks. The tests pin the
 * scheme exactly as NOWPayments documents it: JSON keys sorted
 * recursively, stringified with no whitespace, HMAC-SHA512 with the IPN
 * secret, base64 in the x-nowpayments-sig header. A verifier that
 * serialises differently rejects every real IPN (bricked payments); a
 * verifier that accepts tampered bodies hands out Pro for free.
 */

const SECRET = 'test-ipn-secret';

const IPN_BODY = {
  payment_status: 'finished',
  order_id: 'sub_abc-123',
  order_description: 'Aether Gateway Pro plan (monthly)',
  pay_amount: 5.01,
  pay_currency: 'usdt',
  actually_from: 'nowpayments',
  purchase_id: '4523970943',
  outcome_amount: 5.008,
  outcome_currency: 'usdt',
};

/** Serialises exactly the way NOWPayments signs: sorted keys, no spaces. */
function signAsNowPayments(body: unknown, secret: string): string {
  const sorted = JSON.parse(
    JSON.stringify(body, (_key, value) => {
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        return Object.keys(value)
          .sort()
          .reduce<Record<string, unknown>>((acc, k) => {
            acc[k] = (value as Record<string, unknown>)[k];
            return acc;
          }, {});
      }
      return value;
    })
  );
  return createHmac('sha512', secret).update(JSON.stringify(sorted)).digest('hex');
}

beforeEach(() => {
  vi.stubEnv('NOWPAYMENTS_IPN_SECRET', SECRET);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('the signature gate', () => {
  it('accepts a correctly signed IPN', async () => {
    const { verifyNowPaymentsSignature } = await import('@/lib/billing/ipn-signature');
    const raw = JSON.stringify(IPN_BODY);
    const sig = signAsNowPayments(IPN_BODY, SECRET);
    expect(verifyNowPaymentsSignature(raw, sig)).toBe(true);
  });

  it('accepts the signature regardless of the body key order sent', async () => {
    const { verifyNowPaymentsSignature } = await import('@/lib/billing/ipn-signature');
    // Keys in a different order must still verify: NOWPayments sorts before
    // signing, so the wire order cannot matter.
    const shuffled: Record<string, unknown> = {};
    for (const key of Object.keys(IPN_BODY).reverse()) {
      shuffled[key] = IPN_BODY[key as keyof typeof IPN_BODY];
    }
    const raw = JSON.stringify(shuffled);
    const sig = signAsNowPayments(IPN_BODY, SECRET);
    expect(verifyNowPaymentsSignature(raw, sig)).toBe(true);
  });

  it('rejects a tampered body with the original signature', async () => {
    const { verifyNowPaymentsSignature } = await import('@/lib/billing/ipn-signature');
    const sig = signAsNowPayments(IPN_BODY, SECRET);
    const tampered = { ...IPN_BODY, pay_amount: 0.01, order_id: 'sub_victim-999' };
    expect(verifyNowPaymentsSignature(JSON.stringify(tampered), sig)).toBe(false);
  });

  it('rejects a signature made with the wrong secret', async () => {
    const { verifyNowPaymentsSignature } = await import('@/lib/billing/ipn-signature');
    const raw = JSON.stringify(IPN_BODY);
    const sig = signAsNowPayments(IPN_BODY, 'not-the-secret');
    expect(verifyNowPaymentsSignature(raw, sig)).toBe(false);
  });

  it('rejects a missing signature once the secret is configured', async () => {
    const { verifyNowPaymentsSignature } = await import('@/lib/billing/ipn-signature');
    expect(verifyNowPaymentsSignature(JSON.stringify(IPN_BODY), null)).toBe(false);
    expect(verifyNowPaymentsSignature(JSON.stringify(IPN_BODY), '')).toBe(false);
  });

  it('rejects a signature over invalid JSON', async () => {
    const { verifyNowPaymentsSignature } = await import('@/lib/billing/ipn-signature');
    const sig = signAsNowPayments(IPN_BODY, SECRET);
    expect(verifyNowPaymentsSignature('not json at all', sig)).toBe(false);
  });

  it('signs nested objects with their keys sorted too', async () => {
    const { verifyNowPaymentsSignature } = await import('@/lib/billing/ipn-signature');
    const body = {
      payment_status: 'finished',
      order_id: 'sub_nested-1',
      nested: { zeta: 1, alpha: 2, mid: { b: 1, a: 2 } },
    };
    const raw = JSON.stringify(body);
    const sig = signAsNowPayments(body, SECRET);
    expect(verifyNowPaymentsSignature(raw, sig)).toBe(true);
  });
});

describe('fail-closed: no secret configured', () => {
  it('rejects unsigned webhooks when no IPN secret is configured', async () => {
    vi.stubEnv('NOWPAYMENTS_IPN_SECRET', '');
    const { verifyNowPaymentsSignature, ipnSignatureRequired } = await import(
      '@/lib/billing/ipn-signature'
    );
    expect(ipnSignatureRequired()).toBe(false);
    expect(verifyNowPaymentsSignature(JSON.stringify(IPN_BODY), null)).toBe(false);
  });
});
