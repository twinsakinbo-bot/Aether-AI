import { createHash, timingSafeEqual } from 'crypto';
import { prisma } from '@/lib/db/prisma';
import { invalidateUserUsageCache } from './usage';
import { linkTelegramChat } from './quests';
import { SITE_URL } from '@/lib/config/site';

/** 50,000,000 bonus tokens granted when a user verifies their Telegram account. */
export const TELEGRAM_BONUS_TOKENS = 50_000_000;

/** 5,000,000 bonus tokens granted to both referrer and friend on referral redemption. */
export const REFERRAL_BONUS_TOKENS = 5_000_000;

/** $1.00 (100 cents) = 5,000,000 pay-as-you-go tokens (50,000 tokens per cent). */
export const TOKENS_PER_CENT = 50_000;

function constantTimeEquals(a: string, b: string): boolean {
  const hashA = createHash('sha256').update(a).digest();
  const hashB = createHash('sha256').update(b).digest();
  return timingSafeEqual(hashA, hashB);
}

export interface WalletTransactionItem {
  id: string;
  type: string;
  amountCents: number;
  tokensGranted: number;
  description: string;
  reference: string | null;
  createdAt: string;
}

export interface WalletState {
  walletBalanceCents: number;
  walletTokens: number;
  bonusTokens: number;
  totalExtraTokens: number;
  referralCode: string;
  referralCount: number;
  hasRedeemedReferral: boolean;
  telegramVerified: boolean;
  telegramUsername: string | null;
  telegramVerifiedAt: string | null;
  telegramVerificationCode: string;
  transactions: WalletTransactionItem[];
}

/** Deterministic referral code derived from userId so it never collides. */
export function buildReferralCode(userId: string): string {
  const hash = createHash('sha256').update(`aether-ref:${userId}`).digest('hex').slice(0, 6).toUpperCase();
  return `AETHER-${hash}`;
}

export const TELEGRAM_BOT_USERNAME =
  process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME ||
  process.env.TELEGRAM_BOT_USERNAME ||
  'Aether_AI_Gateway_Bot';

export const TELEGRAM_CHANNEL_USERNAME =
  process.env.NEXT_PUBLIC_TELEGRAM_CHANNEL ||
  process.env.TELEGRAM_CHANNEL_ID ||
  '@AetherGateway';

/** Deterministic Telegram verification token for the user's account. */
export function buildTelegramVerificationCode(userId: string): string {
  const secret = (process.env.TELEGRAM_VERIFY_SECRET || 'aether-tg-verify-v1').trim();
  const digest = createHash('sha256').update(`${secret}:${userId}`).digest('hex').slice(0, 6).toUpperCase();
  return `TG-${digest}`;
}

/** Normalizes a Telegram @username. */
export function normalizeTelegramHandle(raw: string): string {
  const cleaned = raw.trim().replace(/^https?:\/\/t\.me\//i, '').replace(/^@+/, '').trim();
  return cleaned ? `@${cleaned.toLowerCase()}` : '';
}

/** Ensures the user record exists and has a referral code populated. */
async function ensureUserWalletRecord(userId: string) {
  const code = buildReferralCode(userId);
  const existing = await prisma.user.findUnique({ where: { id: userId } });
  if (!existing) {
    return prisma.user.create({
      data: {
        id: userId,
        name: 'Developer',
        plan: 'free',
        referralCode: code,
      },
    });
  }
  if (!existing.referralCode) {
    return prisma.user.update({
      where: { id: userId },
      data: { referralCode: code },
    });
  }
  return existing;
}

/** Fetches the complete wallet, referral, and Telegram verification state for a user. */
export async function getWalletState(userId: string): Promise<WalletState> {
  const user = await ensureUserWalletRecord(userId);

  const [referralCount, transactions] = await Promise.all([
    prisma.user.count({ where: { referredById: userId } }),
    prisma.walletTransaction.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 30,
    }),
  ]);

  const walletBalanceCents = user.walletBalanceCents ?? 0;
  const walletTokens = walletBalanceCents * TOKENS_PER_CENT;
  const bonusTokens = user.bonusTokens ?? 0;

  return {
    walletBalanceCents,
    walletTokens,
    bonusTokens,
    totalExtraTokens: bonusTokens,
    referralCode: user.referralCode || buildReferralCode(userId),
    referralCount,
    hasRedeemedReferral: Boolean(user.referredById),
    telegramVerified: Boolean(user.telegramVerifiedAt),
    telegramUsername: user.telegramUsername ?? null,
    telegramVerifiedAt: user.telegramVerifiedAt ? user.telegramVerifiedAt.toISOString() : null,
    telegramVerificationCode: buildTelegramVerificationCode(userId),
    transactions: transactions.map((tx) => ({
      id: tx.id,
      type: tx.type,
      amountCents: tx.amountCents,
      tokensGranted: tx.tokensGranted,
      description: tx.description,
      reference: tx.reference,
      createdAt: tx.createdAt.toISOString(),
    })),
  };
}

/**
 * Credits a user's wallet balance and grants the corresponding pay-as-you-go
 * fallback tokens (`$1 = 5,000,000 tokens`).
 *
 * Unverified self-service card payments are closed. A valid operator voucher
 * (`WALLET_TOPUP_SECRET`) is required to credit a wallet.
 */
export async function topUpWallet(
  userId: string,
  amountCents: number,
  paymentMethod = 'voucher',
  reference?: string
): Promise<WalletState> {
  const configuredSecret = process.env.WALLET_TOPUP_SECRET?.trim();
  const providedVoucher = reference?.trim();

  if (!configuredSecret || !providedVoucher || !constantTimeEquals(providedVoucher, configuredSecret)) {
    throw new Error(
      'Card payments are currently closed. Use Telegram Verification (+50M tokens) or Referrals (+5M tokens) to earn free tokens, or contact @Aether_AI_Gateway_Bot for a verified top-up voucher.'
    );
  }

  const cents = Math.floor(Number(amountCents));
  if (!Number.isFinite(cents) || cents < 100 || cents > 100_000) {
    throw new Error('Top-up amount must be between $1.00 and $1,000.00.');
  }

  await ensureUserWalletRecord(userId);
  const tokensGranted = cents === 300 ? 30_000_000 : cents * TOKENS_PER_CENT;
  const ref = `voucher_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const dollars = (cents / 100).toFixed(2);
  const label =
    cents === 300
      ? `Verified Voucher ($${dollars} -> +30M tokens & metered access)`
      : `Verified Wallet Voucher ($${dollars} via ${paymentMethod.toUpperCase()})`;

  await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: {
        walletBalanceCents: { increment: cents },
        bonusTokens: { increment: tokensGranted },
      },
    }),
    prisma.walletTransaction.create({
      data: {
        userId,
        type: 'TOPUP',
        amountCents: cents,
        tokensGranted,
        description: label,
        reference: ref,
      },
    }),
  ]);

  invalidateUserUsageCache(userId);
  return getWalletState(userId);
}

/** Extracts a normalized referral code from either a raw code or a full referral URL. */
export function extractReferralCode(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return '';
  try {
    if (trimmed.includes('ref=')) {
      const url = new URL(trimmed.startsWith('http') ? trimmed : `https://aether.local/${trimmed}`);
      const refParam = url.searchParams.get('ref');
      if (refParam) return refParam.trim().toUpperCase();
    }
  } catch {
    // Fall through to regex extraction
  }
  const match = trimmed.match(/AETHER-[A-F0-9]{6}/i);
  if (match) return match[0].toUpperCase();
  return trimmed.toUpperCase();
}

/**
 * Redeems a referral code. Grants 5,000,000 bonus tokens to both the referrer
 * and the invited user. Each user can only redeem one referral code.
 */
export async function redeemReferralCode(userId: string, rawCode: string): Promise<WalletState> {
  const code = extractReferralCode(rawCode);
  if (!code || !/^AETHER-[A-F0-9]{6}$/i.test(code)) {
    throw new Error('Enter a valid referral code (e.g. AETHER-XXXXXX).');
  }

  const user = await ensureUserWalletRecord(userId);
  if (user.referredById) {
    throw new Error('You have already redeemed a referral code on this account.');
  }
  const ownCode = (user.referralCode || buildReferralCode(userId)).toUpperCase();
  if (ownCode === code) {
    throw new Error('You cannot redeem your own referral code.');
  }

  let referrer = await prisma.user.findFirst({
    where: { referralCode: { equals: code, mode: 'insensitive' } },
  });

  // Bounded backfill lookup only for users without referralCode populated yet.
  if (!referrer) {
    const candidates = await prisma.user.findMany({
      where: { referralCode: null, NOT: { id: userId } },
      select: { id: true },
      take: 2000,
    });
    const matched = candidates.find(
      (candidate) => buildReferralCode(candidate.id).toUpperCase() === code
    );
    if (matched) {
      referrer = await prisma.user.update({
        where: { id: matched.id },
        data: { referralCode: code },
      });
    }
  }

  if (!referrer || referrer.id === userId) {
    throw new Error('Referral code not found. Double-check the code and try again.');
  }

  // Prevent mutual referral loops (A refers B, B refers A).
  if (referrer.referredById === userId) {
    throw new Error('Mutual referrals between the same two accounts are not permitted.');
  }

  const referrerId = referrer.id;
  const redeemed = await prisma.$transaction(async (tx) => {
    const claimed = await tx.user.updateMany({
      where: { id: userId, referredById: null },
      data: {
        referredById: referrerId,
        bonusTokens: { increment: REFERRAL_BONUS_TOKENS },
      },
    });
    if (claimed.count === 0) return false;

    await tx.user.update({
      where: { id: referrerId },
      data: {
        bonusTokens: { increment: REFERRAL_BONUS_TOKENS },
      },
    });
    await tx.walletTransaction.create({
      data: {
        userId,
        type: 'REFERRAL_BONUS',
        amountCents: 0,
        tokensGranted: REFERRAL_BONUS_TOKENS,
        description: `Redeemed referral code ${code} (+5M bonus tokens)`,
        reference: `ref_redeem_${userId}`,
      },
    });
    await tx.walletTransaction.create({
      data: {
        userId: referrerId,
        type: 'REFERRAL_BONUS',
        amountCents: 0,
        tokensGranted: REFERRAL_BONUS_TOKENS,
        description: `Referral reward from ${user.name || 'a new developer'} (+5M bonus tokens)`,
        reference: `ref_reward_${referrerId}_${userId}`,
      },
    });
    return true;
  });

  if (!redeemed) {
    throw new Error('You have already redeemed a referral code on this account.');
  }

  invalidateUserUsageCache(userId);
  invalidateUserUsageCache(referrerId);
  return getWalletState(userId);
}

/**
 * Checks whether Telegram verification has been completed via the official bot webhook.
 * Self-service crediting from the browser is disabled so rewards can only be granted
 * after the bot verifies channel membership and chat ownership.
 */
export async function verifyTelegramReward(
  userId: string,
  _rawHandle: string,
  _verificationCode: string
): Promise<WalletState> {
  const user = await ensureUserWalletRecord(userId);
  if (user.telegramVerifiedAt) {
    return getWalletState(userId);
  }

  const expectedCode = buildTelegramVerificationCode(userId);
  throw new Error(
    `Send your verification code (${expectedCode}) directly to @${TELEGRAM_BOT_USERNAME} on Telegram after joining ${TELEGRAM_CHANNEL_USERNAME}. Your +50M bonus activates automatically once the bot verifies your account.`
  );
}

/**
 * Finds a user by their `TG-XXXXXX` verification code and completes verification
 * directly from the Telegram Bot webhook (`@Aether_AI_Gateway_Bot`).
 */
export async function verifyTelegramByBotWebhook(input: {
  code: string;
  telegramUserId: number | string;
  telegramUsername?: string | null;
  firstName?: string | null;
}): Promise<{ ok: boolean; userId?: string; alreadyVerified?: boolean; message: string }> {
  const normalizedCode = input.code.trim().toUpperCase();
  const walletUrl = `${SITE_URL.replace(/\/$/, '')}/dashboard/wallet`;
  if (!/^TG-[A-F0-9]{6}$/.test(normalizedCode)) {
    return {
      ok: false,
      message: `❌ Invalid verification code format. Copy your TG-XXXXXX code from ${walletUrl} and send \`/verify TG-XXXXXX\`.`,
    };
  }

  const allUsers = await prisma.user.findMany({
    select: {
      id: true,
      name: true,
      email: true,
      telegramUsername: true,
      telegramChatId: true,
      telegramVerifiedAt: true,
    },
    take: 5000,
  });

  let matchedUser = allUsers.find(
    (u) => buildTelegramVerificationCode(u.id).toUpperCase() === normalizedCode
  );

  // If the user hasn't had a public.User row created yet, check auth.users as well
  if (!matchedUser) {
    try {
      const authRows = await prisma.$queryRawUnsafe<Array<{ id: string; email: string | null }>>(
        'SELECT id, email FROM auth.users LIMIT 5000'
      );
      const authMatch = authRows.find(
        (u) => buildTelegramVerificationCode(u.id).toUpperCase() === normalizedCode
      );
      if (authMatch) {
        const created = await ensureUserWalletRecord(authMatch.id);
        matchedUser = {
          id: created.id,
          name: created.name,
          email: created.email,
          telegramUsername: created.telegramUsername,
          telegramChatId: created.telegramChatId,
          telegramVerifiedAt: created.telegramVerifiedAt,
        };
      }
    } catch {
      // Ignore if auth.users query is unavailable
    }
  }

  if (!matchedUser) {
    return {
      ok: false,
      message: `❌ Could not find an Aether account matching code \`${normalizedCode}\`. Make sure you are signed in at ${walletUrl} and copy your exact code.`,
    };
  }

  const telegramChatId = String(input.telegramUserId);

  if (matchedUser.telegramVerifiedAt) {
    try {
      await linkTelegramChat(matchedUser.id, telegramChatId);
    } catch {
      // Chat may belong to another account; existing verification still stands.
    }
    return {
      ok: true,
      userId: matchedUser.id,
      alreadyVerified: true,
      message: `✅ Your Aether account is already verified (${matchedUser.telegramUsername || 'Telegram linked'}) and your +50,000,000 bonus tokens are active!`,
    };
  }

  const handle = input.telegramUsername
    ? normalizeTelegramHandle(input.telegramUsername)
    : `@tg_${telegramChatId}`;

  // Check both telegramChatId and telegramUsername uniqueness so changing a
  // username on Telegram cannot be used to claim +50M tokens across accounts.
  const [chatTaken, handleTaken] = await Promise.all([
    prisma.user.findFirst({
      where: {
        telegramChatId,
        NOT: { id: matchedUser.id },
      },
      select: { id: true },
    }),
    prisma.user.findFirst({
      where: {
        telegramUsername: { equals: handle, mode: 'insensitive' },
        NOT: { id: matchedUser.id },
      },
      select: { id: true },
    }),
  ]);

  if (chatTaken || handleTaken) {
    return {
      ok: false,
      message: `❌ This Telegram account (${handle}) has already been used to verify another Aether account.`,
    };
  }

  const matchedUserId = matchedUser.id;
  const credited = await prisma.$transaction(async (tx) => {
    const claimed = await tx.user.updateMany({
      where: { id: matchedUserId, telegramVerifiedAt: null },
      data: {
        telegramUsername: handle,
        telegramChatId,
        telegramVerifiedAt: new Date(),
        bonusTokens: { increment: TELEGRAM_BONUS_TOKENS },
      },
    });
    if (claimed.count === 0) return false;

    await tx.walletTransaction.create({
      data: {
        userId: matchedUserId,
        type: 'TELEGRAM_BONUS',
        amountCents: 0,
        tokensGranted: TELEGRAM_BONUS_TOKENS,
        description: `Telegram verification bonus for ${handle} via @${TELEGRAM_BOT_USERNAME} (+50M free-tier tokens)`,
        reference: `tg_bonus_${matchedUserId}`,
      },
    });
    return true;
  });

  if (!credited) {
    return {
      ok: true,
      userId: matchedUserId,
      alreadyVerified: true,
      message: `✅ Your Aether account is already verified and your +50,000,000 bonus tokens are active!`,
    };
  }

  invalidateUserUsageCache(matchedUserId);

  return {
    ok: true,
    userId: matchedUserId,
    message: `✅ Verified! Your Telegram account (${handle}) is now linked to Aether AI Gateway.\n\n🎁 +50,000,000 bonus tokens have been added to your usage allowance!\n\n👉 Return to your dashboard: ${walletUrl}`,
  };
}

export function walletNowPaymentsApiKey(): string {
  return (process.env.NOWPAYMENTS_API_KEY || '').trim();
}

/**
 * Creates a NOWPayments hosted checkout invoice for a user to top up their wallet with crypto.
 */
export async function createCryptoTopupInvoice(
  userId: string,
  amountDollars: number,
  originUrl?: string
): Promise<{ invoiceUrl: string; invoiceId: string }> {
  const amount = Number(amountDollars);
  if (!Number.isFinite(amount) || amount < 1 || amount > 1000) {
    throw new Error('Top-up amount must be between $1.00 and $1,000.00.');
  }

  const apiKey = walletNowPaymentsApiKey();
  if (!apiKey) {
    throw new Error('Crypto top-ups are not configured on this deployment.');
  }

  const base = (originUrl || SITE_URL).replace(/\/$/, '');

  const orderId = `aether_${userId.slice(0, 8)}_${Date.now()}`;
  const response = await fetch('https://api.nowpayments.io/v1/invoice', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
    },
    body: JSON.stringify({
      price_amount: amount,
      price_currency: 'usd',
      order_id: orderId,
      order_description: `Aether Gateway Balance Top-up ($${amount.toFixed(2)}) - ${userId}`,
      ipn_callback_url: `${base}/api/wallet/nowpayments/webhook`,
      success_url: `${base}/dashboard/wallet?payment=success`,
      cancel_url: `${base}/dashboard/wallet?payment=cancel`,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    console.error('[Wallet] NOWPayments invoice error:', response.status, errorText.slice(0, 300));
    throw new Error('Failed to create crypto invoice. Please try again.');
  }

  const data = (await response.json()) as { invoice_url?: string; id?: string | number };
  if (!data.invoice_url) {
    throw new Error('Payment provider did not return an invoice URL.');
  }

  return {
    invoiceUrl: data.invoice_url,
    invoiceId: String(data.id),
  };
}

/**
 * Processes a verified NOWPayments IPN callback and credits the user's wallet.
 */
export async function processCryptoPaymentWebhook(payload: Record<string, unknown>): Promise<{
  credited: boolean;
  userId?: string;
  amountCents?: number;
}> {
  const status = String(payload.payment_status || '').toLowerCase();
  const paymentId = String(payload.payment_id || payload.invoice_id || '').trim();
  const orderDescription = String(payload.order_description || '');
  const orderId = String(payload.order_id || '').trim();

  // Only credit on terminal success states: 'finished' or 'confirmed'
  if (status !== 'finished' && status !== 'confirmed') {
    return { credited: false };
  }

  if (
    typeof payload.price_currency === 'string' &&
    payload.price_currency.trim() &&
    payload.price_currency.trim().toLowerCase() !== 'usd'
  ) {
    return { credited: false };
  }

  const priceAmount = Number(payload.price_amount);
  const cents = Math.round(priceAmount * 100);
  if (!Number.isFinite(priceAmount) || cents < 100 || cents > 100_000) {
    console.warn('[NOWPayments Webhook] Rejected invalid price_amount:', payload.price_amount);
    return { credited: false };
  }

  // Extract userId from order_description or strict 8-char order_id prefix
  let userId = '';
  const descMatch = orderDescription.match(/-\s*([a-f0-9-]{8,64})$/i);
  if (descMatch) {
    userId = descMatch[1].trim();
  }

  if (!userId && orderId.startsWith('aether_')) {
    const prefix = orderId.replace(/^aether_/, '').split('_')[0];
    if (prefix && /^[a-f0-9-]{8,}$/i.test(prefix)) {
      const userMatch = await prisma.user.findFirst({
        where: { id: { startsWith: prefix } },
        select: { id: true },
      });
      if (userMatch) userId = userMatch.id;
    }
  }

  if (!userId) {
    console.error('[NOWPayments Webhook] Could not match userId for order:', orderId);
    return { credited: false };
  }

  // Deterministic order-level idempotency key so alternating payment_id / invoice_id
  // deliveries for the same order cannot double-credit the wallet.
  const refKey = orderId ? `crypto_order_${orderId}` : `crypto_${paymentId}`;
  const legacyRefKey = paymentId ? `crypto_${paymentId}` : null;
  const existing = await prisma.walletTransaction.findFirst({
    where: {
      reference: legacyRefKey ? { in: [refKey, legacyRefKey] } : refKey,
    },
  });
  if (existing) {
    return { credited: true, userId, amountCents: existing.amountCents };
  }

  const tokensGranted = cents === 300 ? 30_000_000 : cents * TOKENS_PER_CENT;
  const dollars = (cents / 100).toFixed(2);
  const payCurrency = String(payload.pay_currency || 'crypto').toUpperCase();

  await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: {
        walletBalanceCents: { increment: cents },
        bonusTokens: { increment: tokensGranted },
      },
    }),
    prisma.walletTransaction.create({
      data: {
        userId,
        type: 'TOPUP',
        amountCents: cents,
        tokensGranted,
        description: `Crypto Payment ($${dollars} via ${payCurrency})`,
        reference: refKey,
      },
    }),
  ]);

  invalidateUserUsageCache(userId);
  return { credited: true, userId, amountCents: cents };
}
