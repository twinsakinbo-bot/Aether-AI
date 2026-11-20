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
    console.error('[Wallet GET] failed:', (err as Error).message);
    return NextResponse.json(
      { error: 'Failed to load wallet state.' },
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

  let parsed: unknown;
  try {
    parsed = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return NextResponse.json({ error: 'Request body must be a JSON object.' }, { status: 400 });
  }

  const body = parsed as {
    action?: unknown;
    amountCents?: unknown;
    amountDollars?: unknown;
    paymentMethod?: unknown;
    reference?: unknown;
    referralCode?: unknown;
    telegramHandle?: unknown;
    verificationCode?: unknown;
  };

  try {
    switch (body.action) {
      case 'topup': {
        const cents = typeof body.amountCents === 'number' ? body.amountCents : Number(body.amountCents);
        const state = await topUpWallet(
          session.userId,
          cents,
          typeof body.paymentMethod === 'string' ? body.paymentMethod : 'voucher',
          typeof body.reference === 'string' ? body.reference : undefined
        );
        return NextResponse.json({ data: state });
      }
      case 'create_crypto_invoice': {
        if (body.amountDollars === undefined || body.amountDollars === null || body.amountDollars === '') {
          return NextResponse.json({ error: 'An amount in USD is required.' }, { status: 400 });
        }
        const amountDollars = Number(body.amountDollars);
        if (!Number.isFinite(amountDollars) || amountDollars < 1 || amountDollars > 1000) {
          return NextResponse.json(
            { error: 'Top-up amount must be between $1.00 and $1,000.00.' },
            { status: 400 }
          );
        }
        const result = await createCryptoTopupInvoice(session.userId, amountDollars);
        return NextResponse.json({ data: result });
      }
      case 'redeem_referral': {
        const state = await redeemReferralCode(
          session.userId,
          typeof body.referralCode === 'string' ? body.referralCode : ''
        );
        return NextResponse.json({ data: state });
      }
      case 'verify_telegram': {
        const state = await verifyTelegramReward(
          session.userId,
          typeof body.telegramHandle === 'string' ? body.telegramHandle : '',
          typeof body.verificationCode === 'string' ? body.verificationCode : ''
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
