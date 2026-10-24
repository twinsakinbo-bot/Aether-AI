'use client';

import { useEffect, useState } from 'react';
import {
  Wallet,
  Gift,
  Send,
  Copy,
  Check,
  Sparkles,
  ArrowUpRight,
  ShieldCheck,
  Coins,
  CreditCard,
  Users,
  Clock,
  CheckCircle2,
  AlertCircle,
  Zap,
} from 'lucide-react';
import { useDashboardSession } from './DashboardSessionProvider';
import type { WalletState } from '@/lib/gateway/wallet';

const TOPUP_PRESETS = [
  { cents: 200, label: '$2', tokens: '10M tokens', popular: false },
  { cents: 300, label: '$3 Flash', tokens: '30M + Pro Models', popular: true },
  { cents: 500, label: '$5', tokens: '25M tokens', popular: false },
  { cents: 1000, label: '$10', tokens: '50M tokens', popular: false },
];

const PAYMENT_METHODS = [
  { id: 'paystack', label: 'Paystack / Card (NGN & USD)' },
  { id: 'card', label: 'Global Card / Apple Pay' },
  { id: 'crypto', label: 'USDT / Crypto' },
];

function formatTokens(n: number): string {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return n.toLocaleString();
}

export function WalletManager() {
  const session = useDashboardSession();
  const token = session.status === 'ready' ? session.token : null;

  const [state, setState] = useState<WalletState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Top-up state (Card payments closed; verified voucher or instant crypto)
  const [selectedCents, setSelectedCents] = useState<number>(300);
  const [isCustomAmount, setIsCustomAmount] = useState<boolean>(false);
  const [customDollars, setCustomDollars] = useState<string>('');
  const [voucherCode, setVoucherCode] = useState<string>('');

  const parsedCustom = parseFloat(customDollars);
  const effectiveCents = isCustomAmount && Number.isFinite(parsedCustom) && parsedCustom > 0
    ? Math.max(100, Math.min(100_000, Math.round(parsedCustom * 100)))
    : selectedCents;
  const effectiveDollars = effectiveCents / 100;
  const calculatedTokens = effectiveCents === 300 ? 30_000_000 : effectiveCents * 50_000;

  // Referral state
  const [referralInput, setReferralInput] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Telegram verification state
  const [telegramHandle, setTelegramHandle] = useState('');
  const [verificationCode, setVerificationCode] = useState('');

  useEffect(() => {
    const pendingRef =
      typeof window !== 'undefined' ? localStorage.getItem('aether.pending_referral') : null;
    if (pendingRef) setReferralInput(pendingRef);
    if (!token) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch('/api/wallet', {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    })
      .then((res) => res.json())
      .then(async (payload) => {
        if (cancelled) return;
        if (payload?.data) {
          setState(payload.data);
          setVerificationCode(payload.data.telegramVerificationCode || '');
          // Auto-redeem a pending referral code captured during login/signup
          if (pendingRef && !payload.data.hasRedeemedReferral) {
            try {
              const redeemRes = await fetch('/api/wallet', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({
                  action: 'redeem_referral',
                  referralCode: pendingRef,
                }),
              });
              const redeemPayload = await redeemRes.json();
              if (!cancelled && redeemRes.ok && redeemPayload?.data) {
                setState(redeemPayload.data);
                setReferralInput('');
                localStorage.removeItem('aether.pending_referral');
                setSuccess(
                  'Referral code redeemed automatically! +5,000,000 bonus tokens added to your usage allowance.'
                );
              }
            } catch {
              // User can still click Redeem manually
            }
          }
        } else if (payload?.error) {
          setError(payload.error);
        }
      })
      .catch(() => {
        if (!cancelled) setError('Could not load wallet details.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  // Poll wallet state while Telegram is unverified so verifying via @Aether_AI_Gateway_Bot updates the page automatically
  useEffect(() => {
    if (!token || !state || state.telegramVerified) return;
    const interval = setInterval(async () => {
      try {
        const res = await fetch('/api/wallet', {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        const payload = await res.json();
        if (payload?.data?.telegramVerified) {
          setState(payload.data);
          setSuccess(
            'Telegram verified via @Aether_AI_Gateway_Bot! +50,000,000 bonus tokens unlocked on your account.'
          );
        }
      } catch {
        // Ignore transient poll failure
      }
    }, 5000);
    return () => clearInterval(interval);
  }, [token, state]);

  const copyText = (key: string, value: string) => {
    navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const authHeaders = (): Record<string, string> => ({
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  });

  const handleTopUp = async () => {
    setError(null);
    setSuccess(null);
    if (!voucherCode.trim()) {
      setError(
        'Card payments are currently closed. Enter a verified voucher code from @Aether_AI_Gateway_Bot, or claim free tokens via Telegram Verification (+50M) and Referrals (+5M).'
      );
      return;
    }
    setBusyAction('topup');
    try {
      const res = await fetch('/api/wallet', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          action: 'topup',
          amountCents: effectiveCents,
          paymentMethod: 'voucher',
          reference: voucherCode.trim(),
        }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || 'Top-up failed.');
      setState(payload.data);
      setVoucherCode('');
      setSuccess(
        `Added $${effectiveDollars.toFixed(2)} (+${formatTokens(calculatedTokens)} tokens & metered model access) to your wallet and usage quota.`
      );
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleCryptoCheckout = async (dollars: number) => {
    setError(null);
    setSuccess(null);
    if (!Number.isFinite(dollars) || dollars < 1 || dollars > 1000) {
      setError('Amount must be between $1.00 and $1,000.00.');
      return;
    }
    setBusyAction('crypto');
    try {
      const res = await fetch('/api/wallet', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          action: 'create_crypto_invoice',
          amountDollars: dollars,
        }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || 'Could not create crypto invoice.');
      if (payload.data?.invoiceUrl) {
        window.location.href = payload.data.invoiceUrl;
      } else {
        throw new Error('No checkout URL received.');
      }
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleRedeemReferral = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setBusyAction('referral');
    try {
      const res = await fetch('/api/wallet', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          action: 'redeem_referral',
          referralCode: referralInput,
        }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || 'Could not redeem referral code.');
      setState(payload.data);
      setReferralInput('');
      if (typeof window !== 'undefined') {
        localStorage.removeItem('aether.pending_referral');
      }
      setSuccess('Referral code redeemed! +5,000,000 bonus tokens added to your balance.');
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleVerifyTelegram = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setBusyAction('telegram');
    try {
      const res = await fetch('/api/wallet', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          action: 'verify_telegram',
          telegramHandle,
          verificationCode,
        }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || 'Telegram verification failed.');
      setState(payload.data);
      setSuccess('Telegram verified! +50,000,000 bonus tokens unlocked on your account.');
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setBusyAction(null);
    }
  };

  const referralUrl =
    typeof window !== 'undefined' && state?.referralCode
      ? `${window.location.origin}/login?ref=${state.referralCode}`
      : `https://aethergateway.dev/login?ref=${state?.referralCode || 'AETHER'}`;

  return (
    <div className="space-y-8">
      {/* Header Banner */}
      <div className="relative overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface-raised)] p-6 sm:p-7">
        <div
          aria-hidden
          className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full opacity-20 blur-3xl"
          style={{ background: 'var(--accent)' }}
        />
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-1 text-xs font-medium text-[var(--accent)]">
              <Sparkles className="h-3.5 w-3.5" />
              Automatic Quota Failover Enabled
            </div>
            <h1 className="mt-3 text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--fg)]">
              Wallet, Referrals &amp; Rewards
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-[var(--fg-muted)]">
              When your daily or sign-up plan allowance finishes, requests automatically draw from
              your bonus and wallet token pool with zero downtime.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
              <div className="text-[11px] uppercase tracking-wider text-[var(--fg-subtle)]">
                Wallet Balance
              </div>
              <div className="mt-0.5 text-xl font-semibold tabular-nums text-[var(--fg)]">
                ${((state?.walletBalanceCents ?? 0) / 100).toFixed(2)}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--accent-soft)] px-4 py-3">
              <div className="text-[11px] uppercase tracking-wider text-[var(--accent)]">
                Reserve &amp; Bonus Pool
              </div>
              <div className="mt-0.5 text-xl font-semibold tabular-nums text-[var(--fg)]">
                {loading ? '...' : `${formatTokens(state?.bonusTokens ?? 0)} tokens`}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Status Alerts */}
      {error && (
        <div className="flex items-center gap-3 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger)]/10 px-4 py-3 text-sm text-[var(--danger)]">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="flex items-center gap-3 rounded-xl border border-[var(--success)]/40 bg-[var(--success)]/10 px-4 py-3 text-sm text-[var(--success)]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {/* 3-Column Feature Grid: Top-Up, Telegram 50M Verification, Referral System */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* 1. Top-Up Wallet Card (Instant Crypto & Vouchers) */}
        <div className="flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6">
          <div>
            <div className="flex items-center justify-between">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                <Wallet className="h-5 w-5" />
              </div>
              <span className="rounded-full border border-[var(--success)]/40 bg-[var(--success)]/10 px-2.5 py-0.5 text-[11px] font-medium text-[var(--success)] flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--success)] animate-pulse" />
                Crypto Payments Live
              </span>
            </div>

            <h2 className="mt-4 text-lg font-semibold text-[var(--fg)]">Instant Crypto Top-Up</h2>
            <p className="mt-1 text-xs leading-relaxed text-[var(--fg-muted)]">
              Fund your wallet with <strong className="text-[var(--fg)]">USDT, Bitcoin, ETH, SOL, or TON</strong>. Balance is credited automatically and unlocks metered models.
            </p>

            <div className="mt-5 grid grid-cols-2 gap-2.5">
              {TOPUP_PRESETS.map((preset) => {
                const active = !isCustomAmount && selectedCents === preset.cents;
                return (
                  <button
                    key={preset.cents}
                    type="button"
                    onClick={() => {
                      setIsCustomAmount(false);
                      setCustomDollars('');
                      setSelectedCents(preset.cents);
                    }}
                    className={`relative flex flex-col items-start rounded-xl border p-3 text-left transition-all ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--fg)]'
                        : 'border-[var(--border)] bg-[var(--surface-raised)] text-[var(--fg-muted)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    {preset.popular && (
                      <span className="absolute right-2 top-2 rounded bg-[var(--accent)] px-1.5 py-0.5 text-[9px] font-semibold uppercase text-white">
                        Best
                      </span>
                    )}
                    <span className="text-base font-semibold text-[var(--fg)]">{preset.label}</span>
                    <span className="mt-0.5 text-[11px] text-[var(--fg-subtle)]">
                      +{preset.tokens}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Custom Amount Input */}
            <div className="mt-3">
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="custom-topup-amount"
                  className="text-[11px] font-medium uppercase tracking-wider text-[var(--fg-subtle)]"
                >
                  Or enter custom amount ($USD)
                </label>
                {isCustomAmount && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsCustomAmount(false);
                      setCustomDollars('');
                      setSelectedCents(300);
                    }}
                    className="text-[11px] font-medium text-[var(--accent)] hover:underline"
                  >
                    Reset to presets
                  </button>
                )}
              </div>
              <div className="relative flex items-center">
                <span className="absolute left-3 text-xs font-semibold text-[var(--fg-muted)]">$</span>
                <input
                  id="custom-topup-amount"
                  type="number"
                  min="1"
                  max="1000"
                  step="any"
                  placeholder="e.g. 15, 25, 50, 100"
                  value={customDollars}
                  onChange={(e) => {
                    const str = e.target.value;
                    setCustomDollars(str);
                    const val = parseFloat(str);
                    if (Number.isFinite(val) && val > 0) {
                      setIsCustomAmount(true);
                    } else if (!str) {
                      setIsCustomAmount(false);
                    }
                  }}
                  className={`w-full rounded-xl border pl-7 pr-28 py-2 text-xs text-[var(--fg)] placeholder:text-[var(--fg-subtle)] transition-colors focus:border-[var(--accent)] focus:outline-none ${
                    isCustomAmount
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]/20'
                      : 'border-[var(--border)] bg-[var(--surface-raised)]'
                  }`}
                />
                <span className="absolute right-3 text-[11px] text-[var(--fg-muted)] font-mono pointer-events-none">
                  {isCustomAmount && Number.isFinite(parsedCustom) && parsedCustom >= 1
                    ? `+${formatTokens(calculatedTokens)} tokens`
                    : '$1.00 min'}
                </span>
              </div>
            </div>

            <div className="mt-4 space-y-2">
              <label className="block text-[11px] font-medium uppercase tracking-wider text-[var(--fg-subtle)]">
                Admin / Telegram Voucher Code (Optional)
              </label>
              <input
                type="password"
                placeholder="Enter voucher code if you have one..."
                value={voucherCode}
                onChange={(e) => setVoucherCode(e.target.value)}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-2 font-mono text-xs text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:border-[var(--accent)] focus:outline-none"
              />
              <div className="flex items-center justify-between text-[11px] text-[var(--fg-subtle)]">
                <span>Free bonus tokens?</span>
                <a
                  href="https://t.me/Aether_AI_Gateway_Bot"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-[var(--accent)] hover:underline"
                >
                  Verify on Telegram (+50M) <ArrowUpRight className="h-3 w-3" />
                </a>
              </div>
            </div>
          </div>

          <div className="mt-6 space-y-2">
            <button
              type="button"
              disabled={busyAction === 'crypto'}
              onClick={() => handleCryptoCheckout(effectiveDollars)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-contrast)] transition-transform hover:scale-[1.01] active:scale-[0.98] disabled:opacity-50 shadow-sm"
            >
              <Zap className="h-4 w-4" />
              {busyAction === 'crypto'
                ? 'Opening checkout...'
                : `Pay $${effectiveDollars.toFixed(2)} with Crypto (USDT / BTC / ETH)`}
            </button>

            {voucherCode.trim() ? (
              <button
                type="button"
                disabled={busyAction === 'topup'}
                onClick={handleTopUp}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-raised)] px-4 py-2 text-xs font-medium text-[var(--fg)] transition-colors hover:bg-[var(--accent-soft)] disabled:opacity-50"
              >
                <CreditCard className="h-3.5 w-3.5 text-[var(--accent)]" />
                {busyAction === 'topup' ? 'Verifying voucher...' : 'Redeem Voucher Code'}
              </button>
            ) : null}
          </div>
        </div>

        {/* 2. Telegram Verification Card (+50,000,000 Tokens) */}
        <div className="flex flex-col justify-between rounded-2xl border border-[var(--border-strong)] bg-[var(--surface)] p-6">
          <div>
            <div className="flex items-center justify-between">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                <Send className="h-5 w-5" />
              </div>
              <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
                +50,000,000 Tokens
              </span>
            </div>

            <h2 className="mt-4 text-lg font-semibold text-[var(--fg)]">
              Telegram Verification Bonus
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[var(--fg-muted)]">
              Verify your Telegram account and join our developer channel to unlock a one-time grant
              of <strong className="text-[var(--fg)]">50 million bonus tokens</strong> on free-tier
              models.
            </p>

            {state?.telegramVerified ? (
              <div className="mt-5 rounded-xl border border-[var(--success)]/30 bg-[var(--success)]/10 p-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-[var(--success)]">
                  <ShieldCheck className="h-4 w-4" />
                  Verified ({state.telegramUsername})
                </div>
                <p className="mt-1 text-xs text-[var(--fg-muted)]">
                  50,000,000 bonus tokens have been credited to your reserve balance.
                </p>
              </div>
            ) : (
              <form onSubmit={handleVerifyTelegram} className="mt-4 space-y-3">
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] p-3 text-xs space-y-2">
                  <div className="flex items-center justify-between text-[var(--fg-muted)]">
                    <span>1. Join official channel:</span>
                    <a
                      href="https://t.me/AetherGateway"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-[var(--accent)] hover:underline"
                    >
                      Join @AetherGateway <ArrowUpRight className="h-3 w-3" />
                    </a>
                  </div>
                  <div className="flex items-center justify-between text-[var(--fg-muted)]">
                    <span>2. Send code to bot:</span>
                    <a
                      href={`https://t.me/Aether_AI_Gateway_Bot?start=${encodeURIComponent(state?.telegramVerificationCode || 'TG-AETHER')}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-[var(--accent)] hover:underline"
                    >
                      Open @Aether_AI_Gateway_Bot <ArrowUpRight className="h-3 w-3" />
                    </a>
                  </div>
                  <div className="mt-2 flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 font-mono text-xs text-[var(--fg)]">
                    <span>{state?.telegramVerificationCode || 'TG-AETHER'}</span>
                    <button
                      type="button"
                      onClick={() =>
                        copyText('tg-code', state?.telegramVerificationCode || 'TG-AETHER')
                      }
                      className="inline-flex items-center gap-1 text-[11px] text-[var(--accent)]"
                    >
                      {copiedKey === 'tg-code' ? (
                        <>
                          <Check className="h-3 w-3" /> Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" /> Copy
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[var(--fg-subtle)]">
                    2. Your Telegram Username
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="@yourusername"
                    value={telegramHandle}
                    onChange={(e) => setTelegramHandle(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-2 text-xs text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[var(--fg-subtle)]">
                    3. Verification Code
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="TG-XXXXXX"
                    value={verificationCode}
                    onChange={(e) => setVerificationCode(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-2 font-mono text-xs text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={busyAction === 'telegram'}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--fg)] px-4 py-2.5 text-sm font-medium text-[var(--bg)] transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  <ShieldCheck className="h-4 w-4" />
                  {busyAction === 'telegram' ? 'Verifying...' : 'Verify & Claim 50M Tokens'}
                </button>
              </form>
            )}
          </div>

          {state?.telegramVerified && (
            <div className="mt-6 rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] px-3.5 py-2.5 text-xs text-[var(--fg-subtle)]">
              Verified on{' '}
              {state.telegramVerifiedAt
                ? new Date(state.telegramVerifiedAt).toLocaleDateString()
                : 'today'}
            </div>
          )}
        </div>

        {/* 3. Referral Program Card (+5,000,000 Tokens Each) */}
        <div className="flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6">
          <div>
            <div className="flex items-center justify-between">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                <Gift className="h-5 w-5" />
              </div>
              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-raised)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--fg-muted)]">
                <Users className="h-3 w-3 text-[var(--accent)]" />
                {state?.referralCount ?? 0} referred
              </span>
            </div>

            <h2 className="mt-4 text-lg font-semibold text-[var(--fg)]">Invite Developers</h2>
            <p className="mt-1 text-xs leading-relaxed text-[var(--fg-muted)]">
              Give a friend <strong className="text-[var(--fg)]">5,000,000 bonus tokens</strong> and
              get <strong className="text-[var(--fg)]">5,000,000 tokens</strong> in your reserve
              every time someone redeems your code.
            </p>

            <div className="mt-4 space-y-2.5">
              <div>
                <div className="text-[11px] font-medium text-[var(--fg-subtle)]">
                  Your Referral Code
                </div>
                <div className="mt-1 flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-2">
                  <span className="font-mono text-xs font-semibold text-[var(--fg)]">
                    {state?.referralCode || 'AETHER-......'}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText('ref-code', state?.referralCode || '')}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)]"
                  >
                    {copiedKey === 'ref-code' ? (
                      <>
                        <Check className="h-3.5 w-3.5" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" /> Copy
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div>
                <div className="text-[11px] font-medium text-[var(--fg-subtle)]">Share Link</div>
                <div className="mt-1 flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-2">
                  <span className="truncate font-mono text-[11px] text-[var(--fg-muted)]">
                    {referralUrl}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText('ref-link', referralUrl)}
                    className="shrink-0 text-xs font-medium text-[var(--accent)]"
                  >
                    {copiedKey === 'ref-link' ? 'Copied' : 'Copy link'}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-5 border-t border-[var(--border)] pt-4">
            {state?.hasRedeemedReferral ? (
              <div className="flex items-center gap-2 text-xs text-[var(--success)]">
                <CheckCircle2 className="h-4 w-4" />
                Referral bonus redeemed (+5,000,000 tokens)
              </div>
            ) : (
              <form onSubmit={handleRedeemReferral} className="space-y-2">
                <label className="block text-[11px] font-medium text-[var(--fg-subtle)]">
                  Have a friend&apos;s referral code?
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="AETHER-XXXXXX"
                    value={referralInput}
                    onChange={(e) => setReferralInput(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-2 font-mono text-xs uppercase text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:border-[var(--accent)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={busyAction === 'referral' || !referralInput.trim()}
                    className="shrink-0 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-raised)] px-3.5 py-2 text-xs font-medium text-[var(--fg)] transition-colors hover:bg-[var(--accent-soft)] disabled:opacity-50"
                  >
                    {busyAction === 'referral' ? '...' : 'Redeem'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>

      {/* Transaction & Bonus Ledger */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Clock className="h-4 w-4 text-[var(--fg-muted)]" />
            <h2 className="text-base font-semibold text-[var(--fg)]">Wallet &amp; Bonus Ledger</h2>
          </div>
          <span className="text-xs text-[var(--fg-subtle)]">
            {state?.transactions.length ?? 0} entries
          </span>
        </div>

        {!state?.transactions.length ? (
          <div className="mt-6 rounded-xl border border-dashed border-[var(--border)] py-8 text-center text-xs text-[var(--fg-subtle)]">
            No wallet top-ups or bonus grants yet. Verify your Telegram or share your referral code
            to claim your first bonus tokens.
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border)] text-[11px] uppercase tracking-wider text-[var(--fg-subtle)]">
                  <th className="pb-2.5 font-medium">Event</th>
                  <th className="pb-2.5 font-medium">Type</th>
                  <th className="pb-2.5 font-medium">Tokens Added</th>
                  <th className="pb-2.5 font-medium">Amount</th>
                  <th className="pb-2.5 text-right font-medium">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {state.transactions.map((tx) => (
                  <tr key={tx.id} className="text-[var(--fg-muted)]">
                    <td className="py-3 font-medium text-[var(--fg)]">{tx.description}</td>
                    <td className="py-3">
                      <span className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] px-2 py-0.5 font-mono text-[10px] text-[var(--fg-muted)]">
                        {tx.type}
                      </span>
                    </td>
                    <td className="py-3 font-mono font-medium text-[var(--success)]">
                      +{formatTokens(tx.tokensGranted)}
                    </td>
                    <td className="py-3 font-mono">
                      {tx.amountCents > 0 ? `$${(tx.amountCents / 100).toFixed(2)}` : 'Free Grant'}
                    </td>
                    <td className="py-3 text-right text-[var(--fg-subtle)]">
                      {new Date(tx.createdAt).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
