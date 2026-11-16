'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Wallet,
  CreditCard,
  Zap,
  Clock,
  Check,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  ArrowRight,
  ShieldCheck,
  Coins,
  Layers,
  Flame,
  Gift,
} from 'lucide-react';
import { useDashboardSession } from './DashboardSessionProvider';
import type { WalletState } from '@/lib/gateway/wallet';
import { PLANS, Plan } from '@/lib/billing/plans';
import { getBillingState, cancelPlan, BillingState } from '@/lib/billing/billing';

const TOPUP_PRESETS = [
  { cents: 200, label: '$2', tokens: '10M tokens', popular: false },
  { cents: 300, label: '$3 Flash', tokens: '30M + Pro Models', popular: true },
  { cents: 500, label: '$5', tokens: '25M tokens', popular: false },
  { cents: 1000, label: '$10', tokens: '50M tokens', popular: false },
];

function formatTokens(n: number): string {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return n.toLocaleString();
}

interface UsageQuota {
  planSlug: string;
  monthlyTokens: number | null;
  usedTokens: number;
  signupUsedTokens?: number;
  remainingTokens: number | null;
  signupTokens: number | null;
  dailyTokens: number | null;
  dailyUsedTokens: number;
  bonusTokens?: number;
  walletBalanceCents?: number;
  periodStart: string;
  periodEnd: string;
}

export function WalletManager() {
  const searchParams = useSearchParams();
  const initialTab = searchParams.get('tab') === 'plans' || searchParams.get('tab') === 'billing'
    ? 'plans'
    : 'topup';

  const [activeTab, setActiveTab] = useState<'topup' | 'plans' | 'ledger'>(initialTab);
  const [billingInterval, setBillingInterval] = useState<'monthly' | 'yearly'>('monthly');

  const session = useDashboardSession();
  const token = session.status === 'ready' ? session.token : null;

  const [state, setState] = useState<WalletState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Billing & Plan state
  const [billingState, setBillingState] = useState<BillingState>({
    planId: 'free',
    status: 'active',
    currentPeriodEnd: null,
  });
  const [quota, setQuota] = useState<UsageQuota | null>(null);

  // Top-up state
  const [selectedCents, setSelectedCents] = useState<number>(300);
  const [isCustomAmount, setIsCustomAmount] = useState<boolean>(false);
  const [customDollars, setCustomDollars] = useState<string>('');
  const [voucherCode, setVoucherCode] = useState<string>('');

  const parsedCustom = parseFloat(customDollars);
  const effectiveCents =
    isCustomAmount && Number.isFinite(parsedCustom) && parsedCustom > 0
      ? Math.max(100, Math.min(100_000, Math.round(parsedCustom * 100)))
      : selectedCents;
  const effectiveDollars = effectiveCents / 100;
  const calculatedTokens = effectiveCents === 300 ? 30_000_000 : effectiveCents * 50_000;

  useEffect(() => {
    setBillingState(getBillingState());

    if (!token) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    Promise.all([
      fetch('/api/wallet', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      }).then((r) => r.json()),
      fetch('/api/usage?days=1&limit=1', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ])
      .then(([walletPayload, quotaPayload]) => {
        if (cancelled) return;
        if (walletPayload?.data) {
          setState(walletPayload.data);
        } else if (walletPayload?.error) {
          setError(walletPayload.error);
        }

        if (quotaPayload?.data?.quota) {
          setQuota(quotaPayload.data.quota);
        }
      })
      .catch(() => {
        if (!cancelled) setError('Could not load wallet and subscription information.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  const authHeaders = (): Record<string, string> => ({
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  });

  const handleTopUp = async () => {
    setError(null);
    setSuccess(null);
    if (!voucherCode.trim()) {
      setError(
        'Enter a verified voucher code, or choose Instant Crypto Top-Up to fund your wallet.'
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
        `Added $${effectiveDollars.toFixed(2)} (+${formatTokens(calculatedTokens)} tokens) to your wallet.`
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

  const activePlanId = quota?.planSlug || billingState.planId || 'free';

  const handlePlanUpgrade = async (plan: Plan) => {
    setError(null);
    setSuccess(null);
    if (plan.id === activePlanId) return;

    if (plan.id === 'free') {
      if (quota?.planSlug && quota.planSlug !== 'free') {
        setError(
          'Your paid subscription remains active until the end of your current billing period.'
        );
        return;
      }
      cancelPlan();
      setBillingState(getBillingState());
      setSuccess('Switched to Free plan.');
      return;
    }

    setBusyAction(`plan-${plan.id}`);
    try {
      const res = await fetch('/api/billing/checkout', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          planId: plan.id,
          interval: billingInterval,
        }),
      });
      const payload = await res.json().catch(() => ({}));
      const checkoutUrl = payload?.data?.invoiceUrl || payload?.checkoutUrl;
      if (res.ok && checkoutUrl) {
        window.location.href = checkoutUrl;
        return;
      }
      throw new Error(
        payload?.error ||
          'Subscription invoice checkout is currently unavailable. Use Instant Crypto Top-Up on the Balance tab to unlock paid models immediately.'
      );
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not start checkout. Use Instant Crypto Top-Up to fund your wallet directly.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const currentPlan = PLANS.find((p) => p.id === activePlanId) || PLANS[0];
  const isFreePlan = currentPlan.id === 'free';
  const isUnlimitedPlan = currentPlan.monthlyTokens === null && !isFreePlan;
  const usedTokens = isFreePlan
    ? (quota?.signupUsedTokens ?? quota?.usedTokens ?? 0)
    : (quota?.usedTokens ?? 0);
  const bonusReserve = quota?.bonusTokens ?? state?.bonusTokens ?? 0;
  const allowanceTokens = isUnlimitedPlan
    ? null
    : (quota?.monthlyTokens ??
      currentPlan.monthlyTokens ??
      currentPlan.signupTokens ??
      10_000_000);
  const usagePercentage =
    allowanceTokens && allowanceTokens > 0
      ? Math.min(100, Math.round((usedTokens / allowanceTokens) * 100))
      : 0;
  const dailyAllowanceTokens = quota?.dailyTokens ?? currentPlan.dailyTokens ?? null;
  const dailyUsedTokens = quota?.dailyUsedTokens ?? 0;
  const dailyPercentage =
    dailyAllowanceTokens && dailyAllowanceTokens > 0
      ? Math.min(100, Math.round((dailyUsedTokens / dailyAllowanceTokens) * 100))
      : 0;

  return (
    <div className="space-y-8 pb-16">
      {/* Header Banner */}
      <div className="relative overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface-raised)] p-6 sm:p-8">
        <div
          aria-hidden
          className="pointer-events-none absolute -right-16 -top-16 h-60 w-60 rounded-full opacity-20 blur-3xl"
          style={{ background: 'var(--accent)' }}
        />
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-1 text-xs font-medium text-[var(--accent)]">
              <Sparkles className="h-3.5 w-3.5" />
              Unified Billing &amp; Balance Management
            </div>
            <h1 className="mt-3 text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--fg)]">
              Wallet &amp; Billing
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-[var(--fg-muted)]">
              Manage your instant crypto wallet balance, bonus token reserve, subscription plan
              tiers, and automated failover billing in one place.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2 sm:gap-3 shrink-0">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2.5 sm:px-4 sm:py-3">
              <div className="text-[9.5px] sm:text-[11px] font-mono uppercase tracking-normal sm:tracking-wider text-[var(--fg-subtle)] truncate">
                Wallet
              </div>
              <div className="mt-0.5 text-base sm:text-xl font-bold tabular-nums text-[var(--fg)]">
                ${((state?.walletBalanceCents ?? 0) / 100).toFixed(2)}
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2.5 sm:px-4 sm:py-3">
              <div className="text-[9.5px] sm:text-[11px] font-mono uppercase tracking-normal sm:tracking-wider text-[var(--fg-subtle)] truncate">
                Bonus Pool
              </div>
              <div className="mt-0.5 text-base sm:text-xl font-bold tabular-nums text-[var(--success)]">
                +{formatTokens(bonusReserve)}
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--accent-soft)] px-2.5 py-2.5 sm:px-4 sm:py-3">
              <div className="text-[9.5px] sm:text-[11px] font-mono uppercase tracking-normal sm:tracking-wider text-[var(--accent)] truncate">
                Plan Tier
              </div>
              <div className="mt-0.5 text-base sm:text-xl font-bold capitalize text-[var(--fg)] truncate">
                {currentPlan.name}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Standalone Rewards Callout Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-5 py-3.5">
        <div className="flex items-center gap-3">
          <div className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
            <Gift className="h-4.5 w-4.5" />
          </div>
          <div>
            <p className="text-xs sm:text-sm font-semibold text-[var(--fg)]">
              Looking for Free Token Grants?
            </p>
            <p className="text-xs text-[var(--fg-muted)]">
              Rewards now has its own page! Verify your Telegram or invite friends to get up to +50M free tokens.
            </p>
          </div>
        </div>
        <Link
          href="/dashboard/rewards"
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-raised)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent)] transition-colors hover:bg-[var(--accent-soft)]"
        >
          Go to Free Rewards <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {/* Tabs Switcher */}
      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 border-b border-[var(--border)] pb-2.5">
        <button
          type="button"
          onClick={() => setActiveTab('topup')}
          className={`flex shrink-0 whitespace-nowrap items-center gap-1.5 sm:gap-2 rounded-xl px-3 py-1.5 sm:px-4 sm:py-2 text-xs font-semibold transition-all ${
            activeTab === 'topup'
              ? 'border border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)] shadow-sm'
              : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
          }`}
        >
          <Coins className="h-4 w-4" />
          Balance &amp; Crypto Top-Up
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('plans')}
          className={`flex shrink-0 whitespace-nowrap items-center gap-1.5 sm:gap-2 rounded-xl px-3 py-1.5 sm:px-4 sm:py-2 text-xs font-semibold transition-all ${
            activeTab === 'plans'
              ? 'border border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)] shadow-sm'
              : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
          }`}
        >
          <CreditCard className="h-4 w-4" />
          Subscription Plans &amp; Quota
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('ledger')}
          className={`flex shrink-0 whitespace-nowrap items-center gap-1.5 sm:gap-2 rounded-xl px-3 py-1.5 sm:px-4 sm:py-2 text-xs font-semibold transition-all ${
            activeTab === 'ledger'
              ? 'border border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)] shadow-sm'
              : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
          }`}
        >
          <Clock className="h-4 w-4" />
          Transactions &amp; Invoices
        </button>
      </div>

      {/* Alerts */}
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

      {/* TAB 1: BALANCE & TOP-UP */}
      {activeTab === 'topup' && (
        <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_0.8fr] gap-6">
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-7 space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                  <Wallet className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold text-[var(--fg)]">Instant Crypto Top-Up</h2>
                  <p className="text-xs text-[var(--fg-muted)]">
                    Zero markup. 100+ cryptocurrencies accepted via NOWPayments.
                  </p>
                </div>
              </div>
              <span className="shrink-0 whitespace-nowrap rounded-full border border-[var(--success)]/40 bg-[var(--success)]/10 px-2.5 py-0.5 text-[11px] font-medium text-[var(--success)] inline-flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--success)] animate-pulse" />
                Live Automated
              </span>
            </div>

            {/* Presets */}
            <div>
              <label className="block text-[11px] font-medium uppercase tracking-wider text-[var(--fg-subtle)] mb-2">
                Select Amount ($USD)
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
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
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--fg)] shadow-sm'
                          : 'border-[var(--border)] bg-[var(--surface-raised)] text-[var(--fg-muted)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      {preset.popular && (
                        <span className="absolute right-2 top-2 rounded bg-[var(--accent)] px-1.5 py-0.5 text-[9px] font-semibold uppercase text-[var(--accent-contrast)]">
                          Best
                        </span>
                      )}
                      <span className="text-base font-bold text-[var(--fg)]">{preset.label}</span>
                      <span className="mt-0.5 text-[11px] text-[var(--fg-subtle)]">
                        +{preset.tokens}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Custom Amount */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="custom-topup-wallet"
                  className="text-[11px] font-medium uppercase tracking-wider text-[var(--fg-subtle)]"
                >
                  Or Custom Amount ($USD)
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
                  id="custom-topup-wallet"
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
                  className={`w-full rounded-xl border pl-7 pr-28 py-2.5 text-xs text-[var(--fg)] placeholder:text-[var(--fg-subtle)] transition-colors focus:border-[var(--accent)] focus:outline-none ${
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

            {/* Crypto Checkout CTA */}
            <div className="pt-2">
              <button
                type="button"
                disabled={busyAction === 'crypto'}
                onClick={() => handleCryptoCheckout(effectiveDollars)}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-3 text-sm font-semibold text-[var(--accent-contrast)] transition-transform hover:scale-[1.005] active:scale-[0.99] disabled:opacity-50 shadow-md"
              >
                <Zap className="h-4 w-4" />
                {busyAction === 'crypto'
                  ? 'Generating NOWPayments Invoice...'
                  : `Pay $${effectiveDollars.toFixed(2)} with Crypto (USDT, BTC, ETH, SOL, TON)`}
              </button>
              <p className="mt-2 text-center text-[11px] text-[var(--fg-subtle)]">
                Funds credit automatically to your wallet upon network confirmation.
              </p>
            </div>
          </div>

          {/* Right Column: Voucher & Pricing Info */}
          <div className="space-y-6">
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-[var(--fg)]">
                <ShieldCheck className="h-4 w-4 text-[var(--accent)]" />
                Redeem Voucher Code
              </div>
              <p className="text-xs text-[var(--fg-muted)] leading-relaxed">
                Have an administrative voucher or token gift card? Enter the code below to redeem.
              </p>
              <div className="space-y-2">
                <input
                  type="password"
                  placeholder="Paste voucher code..."
                  value={voucherCode}
                  onChange={(e) => setVoucherCode(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-2 text-xs font-mono text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:border-[var(--accent)] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={busyAction === 'topup' || !voucherCode.trim()}
                  onClick={handleTopUp}
                  className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-raised)] px-4 py-2 text-xs font-semibold text-[var(--fg)] transition-colors hover:bg-[var(--accent-soft)] disabled:opacity-50"
                >
                  {busyAction === 'topup' ? 'Verifying...' : 'Redeem Voucher'}
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--fg-subtle)]">
                Token Pricing &amp; Metering
              </h3>
              <ul className="text-xs space-y-2 text-[var(--fg-muted)]">
                <li className="flex items-start gap-2">
                  <span className="text-[var(--accent)] font-bold">✓</span>
                  <span>Any USD top-up unlocks metered paid models &amp; 30 RPM immediately</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-[var(--accent)] font-bold">✓</span>
                  <span>100% pass-through pricing matching catalog rates with zero markup</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-[var(--accent)] font-bold">✓</span>
                  <span>Wallet funds and free bonus tokens never expire at month end</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-[var(--accent)] font-bold">✓</span>
                  <span>Transparent per-request token &amp; cent accounting on every call</span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SUBSCRIPTION PLANS & QUOTA */}
      {activeTab === 'plans' && (
        <div className="space-y-8">
          {/* Active Quota Meter Card */}
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-7">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-[var(--border-subtle)]">
              <div>
                <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--accent)]">
                  Current Billing Cycle
                </span>
                <h2 className="text-xl font-bold text-[var(--fg)] mt-0.5 capitalize">
                  {currentPlan.name} Plan Allowance
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-[var(--accent-soft)] px-3 py-1 text-xs font-semibold text-[var(--accent)] capitalize">
                  Status: {billingState.status}
                </span>
              </div>
            </div>

            <div className="mt-5 space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-[var(--fg-muted)]">
                  <span>{isFreePlan ? 'Sign-Up + Bonus Pool' : 'Monthly Token Usage'}</span>
                  <span className="font-mono text-[var(--fg)]">
                    {isUnlimitedPlan
                      ? `${formatTokens(usedTokens)} used · Unlimited`
                      : `${formatTokens(usedTokens)} / ${formatTokens(allowanceTokens ?? 0)} (${usagePercentage}%)`}
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-[var(--surface-raised)] overflow-hidden border border-[var(--border)]">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: isUnlimitedPlan
                        ? `${usedTokens > 0 ? 15 : 4}%`
                        : `${Math.max(usedTokens > 0 ? 2 : 0, usagePercentage)}%`,
                      background: isUnlimitedPlan
                        ? 'var(--accent)'
                        : usagePercentage > 90
                        ? 'var(--danger)'
                        : usagePercentage > 75
                        ? 'var(--warning)'
                        : 'var(--accent)',
                    }}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--fg-subtle)] pt-0.5">
                  <span>
                    {isFreePlan
                      ? 'Sign-up grant never expires · Bonus Reserve expands both pools'
                      : `Resets on: ${billingState.currentPeriodEnd ? new Date(billingState.currentPeriodEnd).toLocaleDateString() : '1st of next month (UTC)'}`}
                  </span>
                  <span>Automatic fallback to Wallet Balance</span>
                </div>
              </div>

              {dailyAllowanceTokens !== null && (
                <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2">
                  <div className="flex items-center justify-between text-xs text-[var(--fg-muted)]">
                    <span>Today&apos;s Daily Burst Ceiling</span>
                    <span className="font-mono text-[var(--fg)]">
                      {formatTokens(dailyUsedTokens)} / {formatTokens(dailyAllowanceTokens)} ({dailyPercentage}%)
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[var(--surface-raised)] overflow-hidden border border-[var(--border)]">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${Math.max(dailyUsedTokens > 0 ? 2 : 0, dailyPercentage)}%`,
                        background:
                          dailyPercentage > 90
                            ? 'var(--danger)'
                            : dailyPercentage > 75
                            ? 'var(--warning)'
                            : 'var(--accent)',
                      }}
                    />
                  </div>
                  <p className="text-[11px] text-[var(--fg-subtle)]">
                    Resets daily at 00:00 UTC · Protects shared gateway capacity
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Billing Interval Selector */}
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <h3 className="text-base font-semibold text-[var(--fg)]">Choose a subscription plan</h3>
              <p className="text-xs text-[var(--fg-muted)]">
                All paid plans unlock metered models immediately via crypto invoice.
              </p>
            </div>
            <div className="inline-flex items-center rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1">
              <button
                type="button"
                onClick={() => setBillingInterval('monthly')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  billingInterval === 'monthly'
                    ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                    : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setBillingInterval('yearly')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  billingInterval === 'yearly'
                    ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                    : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
                }`}
              >
                Yearly (2 months free)
              </button>
            </div>
          </div>

          {/* Plans Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
            {PLANS.map((plan) => {
              const isCurrent = plan.id === activePlanId;
              const isPopular = plan.popular;
              const displayPrice = billingInterval === 'yearly' && plan.price > 0 ? plan.yearlyPrice : plan.price;
              const displayPeriod = plan.period === 'forever' ? 'forever' : billingInterval === 'yearly' ? 'year' : 'month';
              return (
                <div
                  key={plan.id}
                  className={`relative flex flex-col justify-between rounded-2xl border p-5 transition-all ${
                    isCurrent
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]/20 shadow-md ring-1 ring-[var(--accent)]'
                      : isPopular
                      ? 'border-[var(--border-strong)] bg-[var(--surface)]'
                      : 'border-[var(--border)] bg-[var(--surface)]'
                  }`}
                >
                  {(isCurrent || isPopular) && (
                    <div className="absolute -top-2.5 left-3 right-3 flex items-center justify-between gap-1 pointer-events-none">
                      {isCurrent ? (
                        <span className="rounded-full bg-[var(--accent)] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--accent-contrast)] shadow-xs">
                          Current Plan
                        </span>
                      ) : (
                        <span />
                      )}
                      {isPopular && (
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider shadow-xs ${
                            isCurrent
                              ? 'border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--accent)]'
                              : 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                          }`}
                        >
                          {isCurrent ? 'Popular' : 'Most Popular'}
                        </span>
                      )}
                    </div>
                  )}

                  <div>
                    <h3 className="text-base font-bold text-[var(--fg)]">{plan.name}</h3>
                    <p className="mt-1 text-xs text-[var(--fg-muted)] min-h-[36px]">
                      {plan.description}
                    </p>

                    <div className="mt-4 flex items-baseline gap-1">
                      <span className="text-2xl font-extrabold text-[var(--fg)]">${displayPrice}</span>
                      <span className="text-xs text-[var(--fg-subtle)]">/{displayPeriod}</span>
                    </div>

                    <ul className="mt-5 space-y-2 text-xs text-[var(--fg-muted)]">
                      {plan.features.slice(0, 5).map((f, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <Check className="h-3.5 w-3.5 text-[var(--accent)] shrink-0 mt-0.5" />
                          <span className="leading-snug">{f}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-6 pt-4 border-t border-[var(--border-subtle)]">
                    <button
                      type="button"
                      disabled={isCurrent || busyAction === `plan-${plan.id}`}
                      onClick={() => handlePlanUpgrade(plan)}
                      className={`w-full rounded-xl py-2 px-3 text-xs font-semibold transition-all ${
                        isCurrent
                          ? 'border border-[var(--border)] bg-[var(--surface-raised)] text-[var(--fg-subtle)] cursor-default'
                          : 'bg-[var(--accent)] text-[var(--accent-contrast)] hover:opacity-90 shadow-sm'
                      }`}
                    >
                      {isCurrent
                        ? 'Active Plan'
                        : busyAction === `plan-${plan.id}`
                        ? 'Starting checkout...'
                        : `Switch to ${plan.name}`}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: TRANSACTIONS & LEDGER */}
      {activeTab === 'ledger' && (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6">
          <div className="flex items-center justify-between pb-4 border-b border-[var(--border-subtle)]">
            <div className="flex items-center gap-2.5">
              <Clock className="h-4 w-4 text-[var(--fg-muted)]" />
              <h2 className="text-base font-semibold text-[var(--fg)]">Billing &amp; Wallet Ledger</h2>
            </div>
            <span className="text-xs text-[var(--fg-subtle)]">
              {state?.transactions.length ?? 0} entries
            </span>
          </div>

          {!state?.transactions.length ? (
            <div className="mt-6 rounded-xl border border-dashed border-[var(--border)] py-10 text-center text-xs text-[var(--fg-subtle)]">
              No wallet top-ups or payment transactions recorded yet.
            </div>
          ) : (
            <>
              <div className="md:hidden mt-4 space-y-2.5">
                {state.transactions.map((tx) => (
                  <div
                    key={tx.id}
                    className="rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] p-3.5 space-y-2 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-medium text-[var(--fg)] leading-snug">
                        {tx.description}
                      </span>
                      <span className="shrink-0 font-mono font-semibold text-[var(--success)]">
                        +{formatTokens(tx.tokensGranted)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-[var(--fg-muted)]">
                      <div className="flex items-center gap-2">
                        <span className="rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 font-mono text-[10px]">
                          {tx.type}
                        </span>
                        <span className="font-mono">
                          {tx.amountCents > 0 ? `$${(tx.amountCents / 100).toFixed(2)}` : 'Free Grant'}
                        </span>
                      </div>
                      <span className="text-[var(--fg-subtle)]">
                        {new Date(tx.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden md:block mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border)] text-[11px] uppercase tracking-wider text-[var(--fg-subtle)]">
                      <th className="pb-2.5 font-medium">Event</th>
                      <th className="pb-2.5 font-medium">Type</th>
                      <th className="pb-2.5 font-medium">Tokens Granted</th>
                      <th className="pb-2.5 font-medium">Amount Paid</th>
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
            </>
          )}
        </div>
      )}
    </div>
  );
}
