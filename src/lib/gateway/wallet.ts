import { createHash } from 'crypto';
import { prisma } from '@/lib/db/prisma';
import { invalidateUserUsageCache } from './usage';

/** 50,000,000 bonus tokens granted when a user verifies their Telegram account. */
export const TELEGRAM_BONUS_TOKENS = 50_000_000;

/** 5,000,000 bonus tokens granted to both referrer and friend on referral redemption. */
export const REFERRAL_BONUS_TOKENS = 5_000_000;

/** $1.00 (100 cents) = 5,000,000 pay-as-you-go tokens (50,000 tokens per cent). */
export const TOKENS_PER_CENT = 50_000;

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

/** Deterministic Telegram verification token for the user's account. */
export function buildTelegramVerificationCode(userId: string): string {
  const secret = process.env.TELEGRAM_BOT_SECRET || process.env.NEXTAUTH_SECRET || 'aether-tg-verify-v1';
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

  if (!configuredSecret || !providedVoucher || providedVoucher !== configuredSecret) {
    throw new Error(
      'Card payments are currently closed. Use Telegram Verification (+50M tokens) or Referrals (+5M tokens) to earn free tokens, or contact @AetherGatewayBot for a verified top-up voucher.'
    );
  }

  const cents = Math.floor(Number(amountCents));
  if (!Number.isFinite(cents) || cents < 100 || cents > 100_000) {
    throw new Error('Top-up amount must be between $1.00 and $1,000.00.');
  }

  await ensureUserWalletRecord(userId);
  // Flash Deal: $3.00 (300 cents) grants 30,000,000 tokens (2x standard rate) + metered model access!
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
  if (!code) {
    throw new Error('Please enter a referral code.');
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

  // Backfill lookup: if the referrer has not visited /dashboard/wallet yet,
  // their deterministic code `buildReferralCode(u.id)` may not be saved to `referralCode` column yet.
  if (!referrer) {
    const candidates = await prisma.user.findMany({
      where: { NOT: { id: userId } },
      select: { id: true, name: true, referralCode: true },
    });
    const matched = candidates.find(
      (candidate) =>
        (candidate.referralCode && candidate.referralCode.toUpperCase() === code) ||
        buildReferralCode(candidate.id).toUpperCase() === code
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

  await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: {
        referredById: referrer.id,
        bonusTokens: { increment: REFERRAL_BONUS_TOKENS },
      },
    }),
    prisma.user.update({
      where: { id: referrer.id },
      data: {
        bonusTokens: { increment: REFERRAL_BONUS_TOKENS },
      },
    }),
    prisma.walletTransaction.create({
      data: {
        userId,
        type: 'REFERRAL_BONUS',
        amountCents: 0,
        tokensGranted: REFERRAL_BONUS_TOKENS,
        description: `Redeemed referral code ${code} (+5M bonus tokens)`,
        reference: `ref_redeem_${userId}`,
      },
    }),
    prisma.walletTransaction.create({
      data: {
        userId: referrer.id,
        type: 'REFERRAL_BONUS',
        amountCents: 0,
        tokensGranted: REFERRAL_BONUS_TOKENS,
        description: `Referral reward from ${user.name || 'a new developer'} (+5M bonus tokens)`,
        reference: `ref_reward_${referrer.id}_${userId}`,
      },
    }),
  ]);

  invalidateUserUsageCache(userId);
  invalidateUserUsageCache(referrer.id);
  invalidateUserUsageCache(userId);
  return getWalletState(userId);
}

/**
 * Verifies a user's Telegram membership/handle and grants 50,000,000 bonus tokens
 * once per account and once per unique Telegram username.
 */
export async function verifyTelegramReward(
  userId: string,
  rawHandle: string,
  verificationCode: string
): Promise<WalletState> {
  const handle = normalizeTelegramHandle(rawHandle);
  if (!handle || !/^@[a-z0-9_]{3,32}$/i.test(handle)) {
    throw new Error('Enter a valid Telegram username (e.g. @yourhandle).');
  }

  const user = await ensureUserWalletRecord(userId);
  if (user.telegramVerifiedAt) {
    throw new Error('Telegram verification has already been completed for this account.');
  }

  const expectedCode = buildTelegramVerificationCode(userId);
  if (verificationCode.trim().toUpperCase() !== expectedCode) {
    throw new Error(`Invalid verification code. Copy your code (${expectedCode}) after joining the Telegram channel.`);
  }

  const handleTaken = await prisma.user.findFirst({
    where: {
      telegramUsername: { equals: handle, mode: 'insensitive' },
      NOT: { id: userId },
    },
  });

  if (handleTaken) {
    throw new Error('This Telegram username has already been linked to another account.');
  }

  await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: {
        telegramUsername: handle,
        telegramVerifiedAt: new Date(),
        bonusTokens: { increment: TELEGRAM_BONUS_TOKENS },
      },
    }),
    prisma.walletTransaction.create({
      data: {
        userId,
        type: 'TELEGRAM_BONUS',
        amountCents: 0,
        tokensGranted: TELEGRAM_BONUS_TOKENS,
        description: `Telegram verification bonus for ${handle} (+50M free-tier tokens)`,
        reference: `tg_bonus_${userId}`,
      },
    }),
  ]);

  invalidateUserUsageCache(userId);
  return getWalletState(userId);
}
