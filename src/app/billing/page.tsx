'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Check, Sparkles } from 'lucide-react';
import { GatewayShell } from '@/components/site/GatewayShell';
import {
  PLANS,
  Plan,
  getBillingState,
  upgradePlan,
  cancelPlan,
  isStripeConfigured,
  BillingState,
} from '@/lib/billing/billing';
import { getUserProfile } from '@/lib/auth/user-context';

/**
 * The billing page.
 *
 * A plan here is a monthly allowance of tokens. The numbers come from
 * `lib/billing/plans.ts`, which is the same catalogue the gateway enforces in
 * `lib/gateway/usage.ts`.
 *
 * Tokens are the only limit. The number of calls is shown as a figure, not
 * as a ceiling.
 */

interface UsageQuota {
  planSlug: string;
  /** Null when the plan has no monthly cap. */
  monthlyTokens: number | null;
  usedTokens: number;
  usedRequests?: number;
  remainingTokens: number | null;
  /** Null when the plan has no sign-up grant. */
  signupTokens: number | null;
  signupUsedTokens?: number;
  remainingSignupTokens: number | null;
  /** Null when the plan has no daily ceiling. */
  dailyTokens: number | null;
  dailyUsedTokens?: number;
  remainingDailyTokens: number | null;
  periodStart: string;
  periodEnd: string;
  dayStart?: string;
}

function isUsageQuota(value: unknown): value is UsageQuota {
  if (typeof value !== 'object' || value === null) return false;
  const q = value as Record<string, unknown>;
  return (
    typeof q.usedTokens === 'number' &&
    (q.monthlyTokens === null || typeof q.monthlyTokens === 'number') &&
    (q.remainingTokens === null || typeof q.remainingTokens === 'number')
  );
}

function readQuota(payload: unknown): UsageQuota | null {
  if (typeof payload !== 'object' || payload === null) return null;
  const data = (payload as Record<string, unknown>).data;
  if (typeof data !== 'object' || data === null) return null;
  const quota = (data as Record<string, unknown>).quota;
  return isUsageQuota(quota) ? quota : null;
}

function readString(payload: unknown, key: string): string | null {
  if (typeof payload !== 'object' || payload === null) return null;
  const value = (payload as Record<string, unknown>)[key];
  return typeof value === 'string' ? value : null;
}

function percent(used: number, limit: number | null): number {
  // A plan with no monthly cap has nothing to be a percentage of.
  if (limit === null || !Number.isFinite(limit) || limit <= 0) return 0;
  return Math.min(100, Math.max(0, (used / limit) * 100));
}

function formatNumber(value: number): string {
  return value.toLocaleString('en-US');
}

export default function BillingPage() {
  const [state, setState] = useState<BillingState>({
    planId: 'free',
    status: 'active',
    currentPeriodEnd: null,
  });
  const [message, setMessage] = useState<string | null>(null);
  const [quota, setQuota] = useState<UsageQuota | null>(null);

  useEffect(() => {
    setState(getBillingState());

    const profileId = getUserProfile().id;
    if (!profileId) return;
    const userId: string = profileId;

    let cancelled = false;

    async function loadUsage() {
      try {
        const res = await fetch(`/api/usage?userId=${encodeURIComponent(userId)}`);
        if (!res.ok) return;
        const payload: unknown = await res.json();
        const next = readQuota(payload);
        if (next && !cancelled) setQuota(next);
      } catch {
        // Usage is supplementary. The page works without it.
      }
    }

    void loadUsage();

    return () => {
      cancelled = true;
    };
  }, []);

  const currentPlan = PLANS.find((p) => p.id === state.planId) || PLANS[0];

  const handleUpgrade = async (plan: Plan) => {
    setMessage(null);
    try {
      const res = await fetch('/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planId: plan.id }),
      });
      const payload: unknown = await res.json();
      const error = readString(payload, 'error');
      setMessage(
        error ??
          'Online card payments are currently closed. Claim +50M tokens via Telegram Verification or +5M per Referral in your Wallet.'
      );
    } catch {
      setMessage(
        'Online card payments are currently closed. Claim +50M tokens via Telegram Verification or +5M per Referral in your Wallet.'
      );
    }
  };

  const handleCancel = () => {
    setState(cancelPlan());
    setMessage('Subscription canceled. You are back on the Free plan.');
  };

  const tokenAllowance = quota?.monthlyTokens ?? currentPlan.monthlyTokens;
  const usedTokens = quota?.usedTokens ?? 0;
  const usedRequests = quota?.usedRequests ?? 0;

  // The free plan is a sign-up grant and a daily ceiling, so the page shows
  // the windows the plan actually has rather than a monthly bar that reads
  // as unlimited.
  const dailyAllowance = quota?.dailyTokens ?? currentPlan.dailyTokens ?? null;
  const dailyUsed = quota?.dailyUsedTokens ?? 0;
  const signupAllowance = quota?.signupTokens ?? currentPlan.signupTokens ?? null;
  const signupUsed = quota?.signupUsedTokens ?? 0;

  return (
    <GatewayShell width="wide">
      <div className="py-14 sm:py-20">
        {/* ------------------------------------------------------- heading */}
        <header className="mb-10 max-w-2xl">
          <Link
            href="/settings"
            className="inline-flex items-center gap-1.5 text-[12px] mb-5 transition-opacity hover:opacity-70"
            style={{ color: 'var(--text-muted)' }}
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Back to settings
          </Link>
          <p
            className="text-[11px] font-mono uppercase tracking-wider mb-3"
            style={{ color: 'var(--accent)' }}
          >
            Billing
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight mb-4">
            Your plan and what it allows
          </h1>
          <p
            className="text-sm sm:text-base leading-relaxed max-w-[58ch]"
            style={{ color: 'var(--text-secondary)' }}
          >
            A plan sets a monthly allowance of tokens. The token count comes
            from what the provider reports for each call, so it is the real
            number and not an estimate. The request count is tracked next to
            it.
          </p>
        </header>

        {!isStripeConfigured() && (
          <div
            className="p-3.5 rounded-xl text-[12.5px] leading-relaxed mb-6"
            style={{
              background: 'var(--accent-subtle)',
              border: '1px solid color-mix(in srgb, var(--accent) 26%, var(--border-color))',
              color: 'var(--text-secondary)',
            }}
          >
            Online card payments are currently closed to prevent unverified charges. You can unlock{' '}
            <strong className="text-[var(--fg)]">+50,000,000 tokens</strong> via Telegram Verification
            and <strong className="text-[var(--fg)]">+5,000,000 tokens</strong> per referral in{' '}
            <Link href="/dashboard/wallet" className="underline font-medium" style={{ color: 'var(--accent)' }}>
              Wallet &amp; Rewards
            </Link>
            .
          </div>
        )}

        {message && (
          <div
            className="p-3.5 rounded-xl text-[12.5px] mb-6"
            role="status"
            style={{
              background: 'var(--accent-subtle)',
              border: '1px solid color-mix(in srgb, var(--accent) 26%, var(--border-color))',
              color: 'var(--text-secondary)',
            }}
          >
            {message}
          </div>
        )}

        {/* -------------------------------------------------- current plan */}
        <section
          className="rounded-2xl border p-5 sm:p-6 mb-8"
          style={{
            borderColor: 'var(--border-color)',
            background: 'var(--bg-surface)',
          }}
        >
          <div className="flex flex-wrap items-start justify-between gap-4 mb-5">
            <div>
              <span
                className="text-[11px] font-mono uppercase tracking-wider block mb-1.5"
                style={{ color: 'var(--text-muted)' }}
              >
                Current plan
              </span>
              <div className="flex items-center gap-2">
                <span className="font-display text-xl font-semibold">{currentPlan.name}</span>
                {currentPlan.popular && (
                  <Sparkles
                    className="w-4 h-4"
                    style={{ color: 'var(--accent)' }}
                    aria-hidden="true"
                  />
                )}
              </div>
              {state.currentPeriodEnd ? (
                <span
                  className="text-[12.5px] mt-1 block"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Renews {new Date(state.currentPeriodEnd).toLocaleDateString()}
                </span>
              ) : (
                <span
                  className="text-[12.5px] mt-1 block"
                  style={{ color: 'var(--text-muted)' }}
                >
                  No card on file. The allowance resets on the first of the month
                  in UTC.
                </span>
              )}
            </div>
            {currentPlan.id !== 'free' && (
              <button
                type="button"
                onClick={handleCancel}
                className="px-3.5 py-2 rounded-xl border text-[12.5px] font-medium transition-colors"
                style={{
                  borderColor: 'var(--border-color)',
                  color: 'var(--text-secondary)',
                  background: 'var(--bg-main)',
                }}
              >
                Cancel plan
              </button>
            )}
          </div>

          {/* ------------------------------------------------- usage bars */}
          <dl className="space-y-5">
            <div>
              <div className="flex items-baseline justify-between gap-3 mb-2">
                <dt
                  className="text-[11px] font-mono uppercase tracking-wider"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Tokens
                </dt>
                <dd className="text-[12.5px] tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                  {tokenAllowance === null
                    ? `${formatNumber(usedTokens)} used`
                    : `${formatNumber(usedTokens)} of ${formatNumber(tokenAllowance)}`}
                </dd>
              </div>
              <div
                className="h-1.5 rounded-full overflow-hidden"
                style={{ background: 'var(--border-subtle)' }}
              >
                <div
                  className="h-full rounded-full transition-[width] duration-500"
                  style={{
                    width: `${percent(usedTokens, tokenAllowance)}%`,
                    background: 'var(--accent)',
                  }}
                />
              </div>
            </div>

            {dailyAllowance !== null ? (
              <div>
                <div className="flex items-baseline justify-between gap-3 mb-2">
                  <dt
                    className="text-[11px] font-mono uppercase tracking-wider"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Today
                  </dt>
                  <dd className="text-[12.5px] tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                    {formatNumber(dailyUsed)} of {formatNumber(dailyAllowance)}
                  </dd>
                </div>
                <div
                  className="h-1.5 rounded-full overflow-hidden"
                  style={{ background: 'var(--border-subtle)' }}
                >
                  <div
                    className="h-full rounded-full transition-[width] duration-500"
                    style={{
                      width: `${percent(dailyUsed, dailyAllowance)}%`,
                      background: 'var(--accent)',
                    }}
                  />
                </div>
              </div>
            ) : null}

            {signupAllowance !== null ? (
              <div>
                <div className="flex items-baseline justify-between gap-3 mb-2">
                  <dt
                    className="text-[11px] font-mono uppercase tracking-wider"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Sign-up grant
                  </dt>
                  <dd className="text-[12.5px] tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                    {formatNumber(signupUsed)} of {formatNumber(signupAllowance)}
                  </dd>
                </div>
                <div
                  className="h-1.5 rounded-full overflow-hidden"
                  style={{ background: 'var(--border-subtle)' }}
                >
                  <div
                    className="h-full rounded-full transition-[width] duration-500"
                    style={{
                      width: `${percent(signupUsed, signupAllowance)}%`,
                      background: 'var(--accent)',
                    }}
                  />
                </div>
              </div>
            ) : null}

            <div className="flex items-baseline justify-between gap-3">
              <dt
                className="text-[11px] font-mono uppercase tracking-wider"
                style={{ color: 'var(--text-muted)' }}
              >
                Calls
              </dt>
              <dd className="text-[12.5px] tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                {formatNumber(usedRequests)} this month
              </dd>
            </div>
          </dl>

          <p className="text-[12.5px] mt-5" style={{ color: 'var(--text-muted)' }}>
            The token allowance is checked before a request reaches a provider.
            When it is used up, the next request is refused with a 402 and the
            remaining balance.
          </p>
        </section>

        {/* ------------------------------------------------------- plans */}
        <section>
          <h2
            className="text-[11px] font-mono uppercase tracking-wider mb-4"
            style={{ color: 'var(--text-muted)' }}
          >
            Available plans
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {PLANS.map((plan) => {
              const isCurrent = plan.id === currentPlan.id;
              return (
                <div
                  key={plan.id}
                  className="flex flex-col rounded-2xl border p-5"
                  style={{
                    borderColor: isCurrent
                      ? 'color-mix(in srgb, var(--accent) 45%, var(--border-color))'
                      : 'var(--border-color)',
                    background: 'var(--bg-surface)',
                  }}
                >
                  <span className="font-display text-[15px] font-semibold mb-1">
                    {plan.name}
                  </span>
                  <span className="text-[12.5px] mb-4" style={{ color: 'var(--text-secondary)' }}>
                    ${plan.price}/{plan.period}
                  </span>

                  <dl
                    className="space-y-2 mb-5 pb-5"
                    style={{ borderBottom: '1px solid var(--border-subtle)' }}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <dt
                        className="text-[10px] font-mono uppercase tracking-wider"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        Tokens
                      </dt>
                      <dd className="text-[12.5px] tabular-nums">
                        {plan.signupTokens !== null
                          ? `${formatNumber(plan.signupTokens)} at sign-up`
                          : plan.monthlyTokens === null
                            ? 'Unlimited'
                            : formatNumber(plan.monthlyTokens)}
                      </dd>
                    </div>
                    <div className="flex items-baseline justify-between gap-2">
                      <dt
                        className="text-[10px] font-mono uppercase tracking-wider"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        A day
                      </dt>
                      <dd className="text-[12.5px] tabular-nums">
                        {plan.dailyTokens === null ? 'No limit' : formatNumber(plan.dailyTokens)}
                      </dd>
                    </div>
                  </dl>

                  <ul className="space-y-2 mb-6 flex-1">
                    {plan.features.map((feature) => (
                      <li key={feature} className="flex items-start gap-2">
                        <Check
                          className="w-3.5 h-3.5 mt-0.5 shrink-0"
                          style={{ color: 'var(--accent)' }}
                          aria-hidden="true"
                        />
                        <span
                          className="text-[12.5px] leading-relaxed"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          {feature}
                        </span>
                      </li>
                    ))}
                  </ul>

                  <button
                    type="button"
                    onClick={() => handleUpgrade(plan)}
                    disabled={isCurrent}
                    className="mt-auto w-full px-3.5 py-2.5 rounded-xl text-[13px] font-medium transition-all duration-200 disabled:cursor-default"
                    style={
                      isCurrent
                        ? {
                            background: 'var(--bg-main)',
                            border: '1px solid var(--border-color)',
                            color: 'var(--text-muted)',
                          }
                        : {
                            background: 'var(--accent)',
                            color: 'var(--accent-contrast)',
                            boxShadow: '0 8px 24px -10px rgba(0, 102, 255, 0.7)',
                          }
                    }
                  >
                    {isCurrent ? (
                      <span className="flex items-center justify-center gap-1.5">
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        Current plan
                      </span>
                    ) : (
                      'Switch to this plan'
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* -------------------------------------------- wallet & rewards */}
        <section
          className="mt-10 rounded-2xl border p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5"
          style={{
            borderColor: 'var(--border-strong)',
            background: 'linear-gradient(135deg, var(--accent-subtle), var(--bg-surface))',
          }}
        >
          <div className="space-y-1">
            <span
              className="text-[11px] font-mono uppercase tracking-wider block"
              style={{ color: 'var(--accent)' }}
            >
              Pay-As-You-Go Wallet &amp; Rewards
            </span>
            <h2 className="font-display text-lg font-semibold">
              Need reserve tokens when your plan allowance finishes?
            </h2>
            <p className="text-[13px] leading-relaxed max-w-2xl" style={{ color: 'var(--text-secondary)' }}>
              Top up your wallet ($1 = 5M tokens), invite friends for +5M bonus tokens each, or verify your Telegram account to claim a one-time grant of 50,000,000 bonus tokens.
            </p>
          </div>
          <Link
            href="/dashboard/wallet"
            className="shrink-0 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 hover:brightness-110"
            style={{
              background: 'var(--accent)',
              color: 'var(--accent-contrast)',
            }}
          >
            Open Wallet &amp; Rewards
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </section>

        {/* ---------------------------------------------------------- cta */}
        <div
          className="mt-12 rounded-2xl border p-6 flex flex-col sm:flex-row sm:items-center gap-5"
          style={{
            borderColor: 'color-mix(in srgb, var(--accent) 22%, var(--border-color))',
            background: 'linear-gradient(160deg, var(--accent-subtle), transparent 62%)',
          }}
        >
          <p
            className="text-[13.5px] leading-relaxed flex-1"
            style={{ color: 'var(--text-secondary)' }}
          >
            The per-request history, the daily token totals, and the backend that
            served each call are in the usage page of your dashboard.
          </p>
          <Link
            href="/dashboard/usage"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 hover:brightness-110"
            style={{
              background: 'var(--accent)',
              color: 'var(--accent-contrast)',
              boxShadow: '0 8px 24px -8px rgba(0, 102, 255, 0.7)',
            }}
          >
            Open usage
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </GatewayShell>
  );
}
