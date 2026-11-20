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
  ArrowRight,
  ShieldCheck,
  Coins,
  Gift,
} from 'lucide-react';
import { useDashboardSession } from './DashboardSessionProvider';
import type { WalletState } from '@/lib/gateway/wallet';
import { PLANS, Plan } from '@/lib/billing/plans';
import { getBillingState, cancelPlan, BillingState } from '@/lib/billing/billing';

const TOPUP_PRESETS = [
  { cents: 200, label: '$2', tokens: '10M tokens', popular: false },
  { cents: 300, label: '$3 Flash', tokens: '30M + paid models', popular: true },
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
  const tabParam = searchParams.get('tab');
  const resolvedTab: 'topup' | 'plans' | 'ledger' =
    tabParam === 'plans' || tabParam === 'billing'
      ? 'plans'
      : tabParam === 'ledger' || tabParam === 'transactions'
        ? 'ledger'
        : 'topup';

  const [activeTab, setActiveTab] = useState<'topup' | 'plans' | 'ledger'>(resolvedTab);
  const [billingInterval, setBillingInterval] = useState<'monthly' | 'yearly'>('monthly');

  useEffect(() => {
    if (tabParam) setActiveTab(resolvedTab);
  }, [tabParam, resolvedTab]);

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
  const rawDollars = isCustomAmount ? parsedCustom : selectedCents / 100;
  const effectiveCents =
    isCustomAmount && Number.isFinite(parsedCustom) && parsedCustom >= 1 && parsedCustom <= 1000
      ? Math.round(parsedCustom * 100)
      : isCustomAmount
        ? 0
        : selectedCents;
  const effectiveDollars = isCustomAmount
    ? (Number.isFinite(parsedCustom) ? parsedCustom : 0)
    : selectedCents / 100;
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
        'Enter a verified voucher code, or choose Crypto top-up to fund your wallet.'
      );
      return;
    }
    if (!Number.isFinite(rawDollars) || rawDollars < 1 || rawDollars > 1000) {
      setError('Amount must be between $1.00 and $1,000.00.');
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
          'Subscription invoice checkout is currently unavailable. Use crypto top-up on the Balance tab to unlock paid models immediately.'
      );
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not start checkout. Use crypto top-up to fund your wallet directly.'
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
    <div className="space-y-6 pb-16">
      {/* Header Summary */}
      <div className="aether-card p-6 sm:p-7">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs font-mono text-[var(--fg-muted)]">
              Billing &amp; balance
            </p>
            <h1 className="mt-1 font-display text-2xl sm:text-3xl font-medium tracking-[-0.02em] text-[var(--fg)]">
              Wallet &amp; plans
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--fg-muted)]">
              Fund your USD wallet, track bonus token reserves, and switch subscription tiers
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3 shrink-0">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-main)] px-4 py-3">
              <div className="text-xs text-[var(--fg-muted)] truncate">
                Wallet
              </div>
              <div className="mt-1 font-display text-lg sm:text-xl font-medium tabular-nums text-[var(--fg)]">
                {loading ? '—' : `$${((state?.walletBalanceCents ?? 0) / 100).toFixed(2)}`}
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-main)] px-4 py-3">
              <div className="text-xs text-[var(--fg-muted)] truncate">
                Bonus pool
              </div>
              <div className="mt-1 font-display text-lg sm:text-xl font-medium tabular-nums text-[var(--success)]">
                {loading ? '—' : `+${formatTokens(bonusReserve)}`}
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-main)] px-4 py-3">
              <div className="text-xs text-[var(--fg-muted)] truncate">
                Plan tier
              </div>
              <div className="mt-1 font-display text-lg sm:text-xl font-medium capitalize text-[var(--fg)] truncate">
                {currentPlan.name}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Rewards Link Row */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 aether-card px-5 py-4">
        <div className="flex items-start sm:items-center gap-3">
          <Gift className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0 text-[var(--fg-muted)]" strokeWidth={1.5} aria-hidden="true" />
          <div>
            <p className="text-sm font-medium text-[var(--fg)]">
              Free token grants
            </p>
            <p className="text-xs text-[var(--fg-muted)]">
              Verify Telegram or refer developers for up to +50M free tokens
            </p>
          </div>
        </div>
        <Link href="/dashboard/rewards" className="btn btn-sm shrink-0 self-start sm:self-auto">
          Open rewards
          <ArrowRight className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
        </Link>
      </div>

      {/* Tabs Switcher */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('topup')}
          className={`inline-flex shrink-0 whitespace-nowrap items-center gap-2 h-9 px-3.5 rounded-lg text-xs font-medium transition-colors ${
            activeTab === 'topup'
              ? 'border border-[var(--border-color)] bg-[var(--surface-raised)] text-[var(--accent)]'
              : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
          }`}
        >
          <Coins className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
          Balance &amp; crypto top-up
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('plans')}
          className={`inline-flex shrink-0 whitespace-nowrap items-center gap-2 h-9 px-3.5 rounded-lg text-xs font-medium transition-colors ${
            activeTab === 'plans'
              ? 'border border-[var(--border-color)] bg-[var(--surface-raised)] text-[var(--accent)]'
              : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
          }`}
        >
          <CreditCard className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
          Plans &amp; quota
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('ledger')}
          className={`inline-flex shrink-0 whitespace-nowrap items-center gap-2 h-9 px-3.5 rounded-lg text-xs font-medium transition-colors ${
            activeTab === 'ledger'
              ? 'border border-[var(--border-color)] bg-[var(--surface-raised)] text-[var(--accent)]'
              : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
          }`}
        >
          <Clock className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
          Transactions
        </button>
      </div>

      {/* Alerts */}
      {error && (
        <div className="flex items-center gap-3 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-subtle)] px-4 py-3 text-sm text-[var(--danger)]">
          <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="flex items-center gap-3 rounded-xl border border-[var(--success)]/40 bg-[var(--success-subtle)] px-4 py-3 text-sm text-[var(--success)]">
          <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
          <span>{success}</span>
        </div>
      )}

      {/* TAB 1: BALANCE & TOP-UP */}
      {activeTab === 'topup' && (
        <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_0.8fr] gap-6">
          <div className="aether-card p-6 sm:p-7 space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <Wallet className="w-4 h-4 mt-1 shrink-0 text-[var(--fg-muted)]" strokeWidth={1.5} aria-hidden="true" />
                <div className="min-w-0">
                  <h2 className="font-display text-lg font-medium text-[var(--fg)]">Crypto top-up</h2>
                  <p className="text-xs text-[var(--fg-muted)] mt-0.5">
                    Zero markup. 100+ cryptocurrencies accepted via NOWPayments.
                  </p>
                </div>
              </div>
              <span className="shrink-0 whitespace-nowrap text-xs font-mono text-[var(--fg-muted)] inline-flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--success)]" aria-hidden="true" />
                Instant credit
              </span>
            </div>

            {/* Presets */}
            <div>
              <span className="block text-xs font-medium text-[var(--fg-muted)] mb-2">
                Select amount ($USD)
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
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
                      className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition-colors ${
                        active
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--fg)]'
                          : 'border-[var(--border)] bg-[var(--bg-main)] text-[var(--fg-muted)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-1">
                        <span className="text-base font-medium tabular-nums text-[var(--fg)]">{preset.label}</span>
                        {preset.popular && (
                          <span className="text-[11px] font-mono text-[var(--accent)]">
                            Popular
                          </span>
                        )}
                      </div>
                      <span className="mt-1 text-xs text-[var(--fg-subtle)] tabular-nums">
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
                  className="text-xs font-medium text-[var(--fg-muted)]"
                >
                  Custom amount ($USD)
                </label>
                {isCustomAmount && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsCustomAmount(false);
                      setCustomDollars('');
                      setSelectedCents(300);
                    }}
                    className="text-xs font-medium text-[var(--accent)] hover:underline"
                  >
                    Reset to presets
                  </button>
                )}
              </div>
              <div className="relative flex items-center">
                <span className="absolute left-3 text-xs font-medium text-[var(--fg-muted)]">$</span>
                <input
                  id="custom-topup-wallet"
                  type="number"
                  min="1"
                  max="1000"
                  step="any"
                  placeholder="15, 25, 50, 100"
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
                  className={`w-full h-10 rounded-lg border pl-7 pr-32 text-xs tabular-nums text-[var(--fg)] placeholder:text-[var(--fg-subtle)] transition-colors focus:border-[var(--accent)] focus:outline-none ${
                    isCustomAmount
                      ? 'border-[var(--accent)] bg-[var(--bg-main)]'
                      : 'border-[var(--border)] bg-[var(--bg-main)]'
                  }`}
                />
                <span className="absolute right-3 text-xs text-[var(--fg-muted)] font-mono pointer-events-none tabular-nums">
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
                onClick={() => handleCryptoCheckout(rawDollars)}
                className="btn btn-primary btn-lg w-full tabular-nums"
              >
                <Zap className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                {busyAction === 'crypto'
                  ? 'Creating invoice'
                  : `Pay $${effectiveDollars.toFixed(2)} with crypto`}
              </button>
              <p className="mt-2.5 text-center text-xs text-[var(--fg-subtle)]">
                Supports USDT, BTC, ETH, SOL, and TON. Credits automatically on confirmation.
              </p>
            </div>
          </div>

          {/* Right Column: Voucher & Pricing Info */}
          <div className="space-y-6">
            <div className="aether-card p-6 space-y-4">
              <div className="flex items-center gap-2 text-sm font-medium text-[var(--fg)]">
                <ShieldCheck className="w-4 h-4 text-[var(--fg-muted)]" strokeWidth={1.5} aria-hidden="true" />
                Redeem voucher code
              </div>
              <p className="text-xs text-[var(--fg-muted)] leading-relaxed">
                Enter an administrative voucher or gift code to add credits directly
              </p>
              <div className="space-y-2.5">
                <input
                  type="password"
                  placeholder="Voucher code"
                  value={voucherCode}
                  onChange={(e) => setVoucherCode(e.target.value)}
                  className="w-full h-10 rounded-lg border border-[var(--border)] bg-[var(--bg-main)] px-3 text-xs font-mono text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:border-[var(--accent)] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={busyAction === 'topup' || !voucherCode.trim()}
                  onClick={handleTopUp}
                  className="btn w-full"
                >
                  {busyAction === 'topup' ? 'Verifying' : 'Redeem voucher'}
                </button>
              </div>
            </div>

            <div className="aether-card p-6 space-y-3">
              <h3 className="text-xs font-medium text-[var(--fg-muted)]">
                Metering rules
              </h3>
              <ul className="text-xs space-y-2.5 text-[var(--fg-muted)]">
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 shrink-0 mt-0.5 text-[var(--accent)]" strokeWidth={1.5} aria-hidden="true" />
                  <span>Any USD top-up unlocks metered paid models and 30 RPM immediately</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 shrink-0 mt-0.5 text-[var(--accent)]" strokeWidth={1.5} aria-hidden="true" />
                  <span>100% pass-through pricing matching catalog rates with zero markup</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 shrink-0 mt-0.5 text-[var(--accent)]" strokeWidth={1.5} aria-hidden="true" />
                  <span>Wallet funds and bonus tokens never expire at month end</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 shrink-0 mt-0.5 text-[var(--accent)]" strokeWidth={1.5} aria-hidden="true" />
                  <span>Per-request token and cent accounting in Usage Explorer</span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SUBSCRIPTION PLANS & QUOTA */}
      {activeTab === 'plans' && (
        <div className="space-y-6">
          {/* Active Quota Meter Card */}
          <div className="aether-card p-6 sm:p-7">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-[var(--border-subtle)]">
              <div>
                <span className="text-xs font-mono text-[var(--fg-muted)]">
                  Current billing cycle
                </span>
                <h2 className="font-display text-xl font-medium text-[var(--fg)] mt-1 capitalize">
                  {currentPlan.name} plan allowance
                </h2>
              </div>
              <span className="text-xs font-mono text-[var(--success)] capitalize">
                Status: {billingState.status}
              </span>
            </div>

            <div className="mt-5 space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-[var(--fg-muted)]">
                  <span>{isFreePlan ? 'Sign-up + bonus pool' : 'Monthly token usage'}</span>
                  <span className="font-mono tabular-nums text-[var(--fg)]">
                    {isUnlimitedPlan
                      ? `${formatTokens(usedTokens)} used · Unlimited`
                      : `${formatTokens(usedTokens)} / ${formatTokens(allowanceTokens ?? 0)} (${usagePercentage}%)`}
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-[var(--surface-raised)] overflow-hidden">
                  <div
                    className="h-full rounded-full"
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
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--fg-subtle)] pt-0.5">
                  <span>
                    {isFreePlan
                      ? 'Sign-up grant never expires · Bonus reserve expands both pools'
                      : `Resets on: ${quota?.periodEnd ? new Date(quota.periodEnd).toLocaleDateString() : billingState.currentPeriodEnd ? new Date(billingState.currentPeriodEnd).toLocaleDateString() : '1st of next month (UTC)'}`}
                  </span>
                  <span>Falls back to wallet balance automatically</span>
                </div>
              </div>

              {dailyAllowanceTokens !== null && (
                <div className="pt-4 border-t border-[var(--border-subtle)] space-y-2">
                  <div className="flex items-center justify-between text-xs text-[var(--fg-muted)]">
                    <span>Daily burst ceiling</span>
                    <span className="font-mono tabular-nums text-[var(--fg)]">
                      {formatTokens(dailyUsedTokens)} / {formatTokens(dailyAllowanceTokens)} ({dailyPercentage}%)
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[var(--surface-raised)] overflow-hidden">
                    <div
                      className="h-full rounded-full"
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
                  <p className="text-xs text-[var(--fg-subtle)]">
                    Resets daily at 00:00 UTC
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Billing Interval Selector */}
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <h3 className="font-display text-base font-medium text-[var(--fg)]">Subscription plans</h3>
              <p className="text-xs text-[var(--fg-muted)] mt-0.5">
                Paid plans unlock metered models immediately via crypto invoice
              </p>
            </div>
            <div className="inline-flex items-center rounded-lg border border-[var(--border)] bg-[var(--bg-main)] p-0.5">
              <button
                type="button"
                onClick={() => setBillingInterval('monthly')}
                className={`px-3 h-8 rounded-md text-xs font-medium transition-colors ${
                  billingInterval === 'monthly'
                    ? 'bg-[var(--surface-raised)] text-[var(--accent)]'
                    : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setBillingInterval('yearly')}
                className={`px-3 h-8 rounded-md text-xs font-medium transition-colors ${
                  billingInterval === 'yearly'
                    ? 'bg-[var(--surface-raised)] text-[var(--accent)]'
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
                  className={`aether-card flex flex-col justify-between p-5 ${
                    isCurrent ? 'border-[var(--accent)]' : ''
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-base font-medium text-[var(--fg)]">{plan.name}</h3>
                      {isCurrent ? (
                        <span className="text-xs font-mono text-[var(--accent)]">Current</span>
                      ) : isPopular ? (
                        <span className="text-xs font-mono text-[var(--fg-muted)]">Popular</span>
                      ) : null}
                    </div>
                    <p className="mt-1.5 text-xs text-[var(--fg-muted)] min-h-[36px] leading-snug">
                      {plan.description}
                    </p>

                    <div className="mt-4 flex items-baseline gap-1">
                      <span className="font-display text-2xl font-medium tabular-nums text-[var(--fg)]">${displayPrice}</span>
                      <span className="text-xs text-[var(--fg-subtle)]">/{displayPeriod}</span>
                    </div>

                    <ul className="mt-5 space-y-2 text-xs text-[var(--fg-muted)]">
                      {plan.features.slice(0, 5).map((f, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <Check className="w-4 h-4 text-[var(--accent)] shrink-0 mt-0.5" strokeWidth={1.5} aria-hidden="true" />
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
                      className={`btn btn-sm w-full ${
                        isCurrent ? '' : 'btn-primary'
                      }`}
                    >
                      {isCurrent
                        ? 'Current plan'
                        : busyAction === `plan-${plan.id}`
                        ? 'Starting checkout'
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
        <div className="aether-card p-6">
          <div className="flex items-center justify-between pb-4 border-b border-[var(--border-subtle)]">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-[var(--fg-muted)]" strokeWidth={1.5} aria-hidden="true" />
              <h2 className="font-display text-base font-medium text-[var(--fg)]">Wallet ledger</h2>
            </div>
            <span className="text-xs font-mono tabular-nums text-[var(--fg-subtle)]">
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
                    className="rounded-xl border border-[var(--border)] bg-[var(--bg-main)] p-3.5 space-y-2 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-medium text-[var(--fg)] leading-snug">
                        {tx.description}
                      </span>
                      <span className="shrink-0 font-mono font-medium tabular-nums text-[var(--success)]">
                        +{formatTokens(tx.tokensGranted)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs text-[var(--fg-muted)]">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs text-[var(--fg-muted)]">
                          {tx.type}
                        </span>
                        <span className="font-mono tabular-nums">
                          {tx.amountCents > 0 ? `$${(tx.amountCents / 100).toFixed(2)}` : 'Free grant'}
                        </span>
                      </div>
                      <span className="tabular-nums text-[var(--fg-subtle)]">
                        {new Date(tx.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden md:block mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border)] text-xs text-[var(--fg-subtle)]">
                      <th className="pb-2.5 font-medium">Event</th>
                      <th className="pb-2.5 font-medium">Type</th>
                      <th className="pb-2.5 font-medium">Tokens granted</th>
                      <th className="pb-2.5 font-medium">Amount paid</th>
                      <th className="pb-2.5 text-right font-medium">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {state.transactions.map((tx) => (
                      <tr key={tx.id} className="text-[var(--fg-muted)]">
                        <td className="py-3 font-medium text-[var(--fg)]">{tx.description}</td>
                        <td className="py-3">
                          <span className="rounded-md border border-[var(--border)] bg-[var(--bg-main)] px-2 py-0.5 font-mono text-xs text-[var(--fg-muted)]">
                            {tx.type}
                          </span>
                        </td>
                        <td className="py-3 font-mono font-medium tabular-nums text-[var(--success)]">
                          +{formatTokens(tx.tokensGranted)}
                        </td>
                        <td className="py-3 font-mono tabular-nums">
                          {tx.amountCents > 0 ? `$${(tx.amountCents / 100).toFixed(2)}` : 'Free grant'}
                        </td>
                        <td className="py-3 text-right tabular-nums text-[var(--fg-subtle)]">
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
