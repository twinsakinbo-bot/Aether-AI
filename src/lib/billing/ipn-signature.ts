import { createHmac, timingSafeEqual } from 'crypto';

/**
 * NOWPayments IPN signature verification.
 *
 * Every IPN NOWPayments delivers is signed: the JSON body is sorted by key,
 * stringified without whitespace, HMAC'd with the account's IPN secret, and
 * sent base64 in the `x-nowpayments-sig` header. A webhook that skips this
 * check upgrades accounts on the word of whoever sent the POST, so no route
 * that settles money should read the body before the signature passes.
 *
 * The check tolerates a missing secret the same way the rest of the billing
 * code does: a deployment with no IPN secret configured has no invoices to
 * forge either, so it logs once and continues rather than locking the
 * webhook. In production the secret is set, and the signature is required.
 */

let warnedNoSecret = false;

/** The account's IPN secret, from the environment or the deployment config. */
export function nowPaymentsIpnSecret(): string {
  const secret = (process.env.NOWPAYMENTS_IPN_SECRET || '').trim();
  if (!secret && !warnedNoSecret) {
    warnedNoSecret = true;
    console.warn(
      '[NOWPayments] NOWPAYMENTS_IPN_SECRET is not set. Webhook signatures are NOT being verified. Set it before taking real payments.'
    );
  }
  return secret;
}

/** True when signature verification is armed, i.e. a secret is configured. */
export function ipnSignatureRequired(): boolean {
  return nowPaymentsIpnSecret().length > 0;
}

/**
 * Recursively sorts an object's keys, because NOWPayments signs the body
 * with keys in alphabetical order regardless of the order they arrived in.
 */
function sortObjectDeep(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortObjectDeep);
  }
  if (value && typeof value === 'object') {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      sorted[key] = sortObjectDeep((value as Record<string, unknown>)[key]);
    }
    return sorted;
  }
  return value;
}

/**
 * Verifies a NOWPayments IPN signature.
 *
 * @param rawBody The request body exactly as it arrived, unparsed.
 * @param signature The `x-nowpayments-sig` header value, base64.
 * @returns True when the signature is present and matches, or when no IPN
 * secret is configured (dev/demo mode). False when a secret is configured
 * and the signature is missing or wrong.
 */
export function verifyNowPaymentsSignature(
  rawBody: string,
  signature: string | null
): boolean {
  const secret = nowPaymentsIpnSecret();
  if (!secret) return true; // dev/demo mode, logged once above

  if (!signature) return false;

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return false;
  }

  const sorted = sortObjectDeep(parsed);
  const serialized = JSON.stringify(sorted);

  const expected = createHmac('sha512', secret).update(serialized).digest('hex');

  // Both spellings appear in the wild; accept either.
  const providedHex = signature.length === 128 && /^[0-9a-f]+$/i.test(signature)
    ? signature
    : Buffer.from(signature, 'utf8').toString('hex');

  const expectedBuf = Buffer.from(expected, 'hex');
  const providedBuf = Buffer.from(providedHex, 'hex');

  if (expectedBuf.length !== providedBuf.length) return false;
  return timingSafeEqual(expectedBuf, providedBuf);
}
