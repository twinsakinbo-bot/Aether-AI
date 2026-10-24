import { NextRequest, NextResponse } from 'next/server';
import { resolveSession } from '@/lib/auth/session';
import { checkRateLimit } from '@/lib/security/rate-limiter';
import {
  getWalletState,
  topUpWallet,
  redeemReferralCode,
  verifyTelegramReward,
  createCryptoTopupInvoice,
} from '@/lib/gateway/wallet';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const session = await resolveSession(req);
  if (session.isGuest || !session.userId) {
    return NextResponse.json({ error: 'Sign in to access your wallet and rewards.' }, { status: 401 });
  }

  try {
    const state = await getWalletState(session.userId);
    return NextResponse.json({ data: state });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: (err as Error).message || 'Failed to load wallet state.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const session = await resolveSession(req);
  if (session.isGuest || !session.userId) {
    return NextResponse.json({ error: 'Sign in to update your wallet.' }, { status: 401 });
  }

  const rateLimit = checkRateLimit(`wallet:${session.userId}`, 20, 60_000);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: 'Too many wallet actions. Please wait a moment and try again.' },
      { status: 429 }
    );
  }

  let body: {
    action?: string;
    amountCents?: number;
    amountDollars?: number;
    paymentMethod?: string;
    reference?: string;
    referralCode?: string;
    telegramHandle?: string;
    verificationCode?: string;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  try {
    switch (body.action) {
      case 'topup': {
        const state = await topUpWallet(
          session.userId,
          Number(body.amountCents || 0),
          body.paymentMethod || 'card',
          body.reference
        );
        return NextResponse.json({ data: state });
      }
      case 'create_crypto_invoice': {
        const origin = req.headers.get('origin') || undefined;
        const result = await createCryptoTopupInvoice(
          session.userId,
          Number(body.amountDollars || 3.0),
          origin
        );
        return NextResponse.json({ data: result });
      }
      case 'redeem_referral': {
        const state = await redeemReferralCode(session.userId, body.referralCode || '');
        return NextResponse.json({ data: state });
      }
      case 'verify_telegram': {
        const state = await verifyTelegramReward(
          session.userId,
          body.telegramHandle || '',
          body.verificationCode || ''
        );
        return NextResponse.json({ data: state });
      }
      default:
        return NextResponse.json({ error: 'Unsupported wallet action.' }, { status: 400 });
    }
  } catch (err: unknown) {
    return NextResponse.json(
      { error: (err as Error).message || 'Wallet operation failed.' },
      { status: 400 }
    );
  }
}
