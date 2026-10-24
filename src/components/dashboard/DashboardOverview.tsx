'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowRight,
  Check,
  Copy,
  KeyRound,
  Sparkles,
  TrendingUp,
  Wallet,
  Zap,
} from 'lucide-react';
import { useDashboardSession } from './DashboardSessionProvider';
import { fetchUsage } from './api';
import type { QuotaSnapshot, RequestLogEntry } from './types';

/**
 * The dashboard overview.
 *
 * Two things, side by side. On the left, the setup guide, because a new
 * account has three things to do before the gateway is useful. On the right,
 * the state of the account: how much of the allowance is left, and what has
 * been happening.
 *
 * The guide checks what is actually true rather than always showing three
 * steps, so an account that has been set up does not keep being told to set
 * itself up.
 */

interface AccountInfo {
  email: string | null;
  name: string | null;
  plan: string;
  isAdmin: boolean;
}

const PLAN_NAMES: Record<string, string> = {
  free: 'Free',
  starter: 'Starter',
  pro: 'Pro',
  business: 'Business',
  unlimited: 'Unlimited',
};

function formatNumber(value: number): string {
  return value.toLocaleString('en-US');
}

function formatTokens(value: number | null | undefined): string {
  return formatAllowance(value);
}

/**
 * The fraction of the allowance that has been used, from 0 to 1.
 *
 * A null limit means the plan has no monthly cap, so there is no fraction.
 */
function usedFraction(used: number, limit: number | null | undefined): number {
  if (limit === null || limit === undefined || limit <= 0) return 0;
  return Math.min(1, used / limit);
}

/**
 * The allowance, in a form a person can read.
 *
 * Undefined means the allowance is not known yet, which is not the same as
 * there being no limit.
 */
function formatAllowance(value: number | null | undefined): string {
  if (value === undefined) return '—';
  if (value === null) return 'Unlimited';
  if (value >= 1_000_000) return `${Number((value / 1_000_000).toFixed(2))}M`;
  if (value >= 1_000) return `${Math.round(value / 1_000)}K`;
  return String(value);
}

export function DashboardOverview() {
  const session = useDashboardSession();
  const token = session.status === 'ready' ? session.token : null;

  const [quota, setQuota] = useState<QuotaSnapshot | null>(null);
  const [requests, setRequests] = useState<RequestLogEntry[]>([]);
  const [account, setAccount] = useState<AccountInfo | null>(null);
  const [keys, setKeys] = useState<{ total: number; active: number }>({ total: 0, active: 0 });
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;

    const pendingRef =
      typeof window !== 'undefined' ? localStorage.getItem('aether.pending_referral') : null;

    const loadDashboard = async () => {
      if (pendingRef) {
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
          if (redeemRes.ok) {
            localStorage.removeItem('aether.pending_referral');
          }
        } catch {
          // Will retry on wallet page
        }
      }

      const [usage, me, keyList] = await Promise.all([
        fetchUsage(token).catch(() => null),
        fetch('/api/me', { headers: { Authorization: `Bearer ${token}` } })
          .then((res) => (res.ok ? res.json() : null))
          .catch(() => null),
        fetch('/api/keys', { headers: { Authorization: `Bearer ${token}` } })
          .then((res) => (res.ok ? res.json() : null))
          .catch(() => null),
      ]);

      if (cancelled) return;
      if (usage) {
        setQuota(usage.quota);
        setRequests(usage.requests.slice(0, 5));
      }
      if (me?.data) setAccount(me.data as AccountInfo);
      if (keyList?.data) {
        const list = keyList.data as Array<{ revokedAt: string | null }>;
        setKeys({
          total: list.length,
          active: list.filter((key) => !key.revokedAt).length,
        });
      }
    };

    void loadDashboard();

    return () => {
      cancelled = true;
    };
  }, [token]);

  const usedTokens = quota?.usedTokens ?? 0;
  // Three states, not two. `undefined` means there is no quota to show, which
  // is what a failed fetch looks like. `null` means the plan genuinely has no
  // monthly cap. A number is the allowance. Collapsing the first two made a
  // failed fetch report an unlimited allowance.
  const remainingTokens = quota ? quota.remainingTokens : undefined;
  const monthlyTokens = quota ? quota.monthlyTokens : undefined;
  const fraction = usedFraction(usedTokens, monthlyTokens ?? null);
  const planName = PLAN_NAMES[quota?.planSlug ?? 'free'] ?? 'Free';

  const siteUrl =
    typeof window !== 'undefined' ? window.location.origin : process.env.NEXT_PUBLIC_SITE_URL || 'https://obasi-ai.vercel.app';

  const curl = `curl ${siteUrl}/api/v1/chat/completions \\
  -H "Authorization: Bearer aether_live_..." \\
  -H "Content-Type: application/json" \\
  -d '{"model":"aether-llama-3-3-70b","messages":[{"role":"user","content":"Hello"}]}'`;

  const copy = async () => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(curl);
      } else {
        const area = document.createElement('textarea');
        area.value = curl;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        document.body.removeChild(area);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // A blocked clipboard is not worth an error. The code is on screen.
    }
  };

  const steps = [
    {
      title: 'Create an API key',
      body: 'A key for your app or your service. It is shown once.',
      done: keys.active > 0,
      href: '/dashboard/api-keys',
      icon: KeyRound,
    },
    {
      title: 'Send your first request',
      body: 'Point any OpenAI client at the base URL and your key.',
      done: requests.length > 0,
      href: '/playground',
      icon: Zap,
    },
    {
      title: 'Check your usage',
      body: 'Every call is logged with its latency and its token cost.',
      done: false,
      href: '/dashboard/usage',
      icon: Activity,
    },
  ];

  const actions = [
    {
      title: 'API keys',
      body: 'Create a key for your app or service.',
      href: '/dashboard/api-keys',
      icon: KeyRound,
    },
    {
      title: 'Wallet & Rewards',
      body: 'Top up your wallet, invite friends (+5M), or verify Telegram (+50M tokens).',
      href: '/dashboard/wallet',
      icon: Wallet,
    },
    {
      title: 'Usage logs',
      body: 'Inspect requests, errors, and token spend.',
      href: '/dashboard/usage',
      icon: Activity,
    },
  ];

  const barColor =
    fraction >= 1 ? '#f43f5e' : fraction >= 0.85 ? '#f59e0b' : 'var(--accent)';

  return (
    <div className="space-y-6">
      <header>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight">
          Overview
        </h1>
        <p className="text-sm mt-2 max-w-2xl leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          Your keys, your balance, and what your last requests did.
        </p>
      </header>

      {/* ------------------------------------------------- get started */}
      <section
        className="rounded-2xl border overflow-hidden"
        style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
        aria-labelledby="get-started-heading"
      >
        <div className="grid lg:grid-cols-[1fr_1.15fr]">
          {/* the guide */}
          <div className="p-6 sm:p-7">
            <p
              className="text-[10px] font-mono uppercase tracking-wider mb-3"
              style={{ color: 'var(--text-muted)' }}
            >
              Get started
            </p>
            <h2
              id="get-started-heading"
              className="font-display text-xl sm:text-2xl font-semibold tracking-tight mb-3"
            >
              Build on your gateway in minutes
            </h2>
            <p
              className="text-[13.5px] leading-relaxed mb-5 max-w-[46ch]"
              style={{ color: 'var(--text-secondary)' }}
            >
              Three things, in order. The first request takes about two minutes from
              here.
            </p>

            <ol className="space-y-2">
              {steps.map((step, index) => {
                const Icon = step.icon;
                return (
                  <li key={step.title}>
                    <Link
                      href={step.href}
                      className="flex items-center gap-3 p-3 rounded-xl border transition-colors"
                      style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}
                    >
                      <span
                        className="shrink-0 w-6 h-6 rounded-lg flex items-center justify-center"
                        style={{
                          background: step.done ? 'rgba(34, 197, 94, 0.14)' : 'var(--accent-subtle)',
                          color: step.done ? '#22c55e' : 'var(--accent)',
                        }}
                      >
                        {step.done ? (
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="block text-[13px] font-medium">
                          {index + 1}. {step.title}
                        </span>
                        <span
                          className="block text-[11.5px] truncate"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {step.body}
                        </span>
                      </span>
                      <ArrowRight
                        className="w-3.5 h-3.5 shrink-0"
                        style={{ color: 'var(--text-muted)' }}
                        aria-hidden="true"
                      />
                    </Link>
                  </li>
                );
              })}
            </ol>
          </div>

          {/* the first request */}
          <div
            className="p-6 sm:p-7 border-t lg:border-t-0 lg:border-l flex flex-col"
            style={{ borderColor: 'var(--border-color)' }}
          >
            <div className="flex items-center justify-between gap-3 mb-4">
              <h3 className="font-display text-[15px] font-semibold">First API request</h3>
              <button
                type="button"
                onClick={() => void copy()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition-colors"
                style={{
                  border: '1px solid var(--border-color)',
                  color: copied ? 'var(--accent)' : 'var(--text-secondary)',
                }}
              >
                {copied ? (
                  <Check className="w-3 h-3" aria-hidden="true" />
                ) : (
                  <Copy className="w-3 h-3" aria-hidden="true" />
                )}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>

            <pre
              className="text-[11.5px] leading-relaxed overflow-x-auto p-3.5 rounded-xl font-mono flex-1"
              style={{
                background: 'var(--bg-main)',
                border: '1px solid var(--border-color)',
                color: 'var(--text-primary)',
              }}
            >
              <code>{curl}</code>
            </pre>

            <dl className="mt-4 space-y-2 text-[12.5px]">
              <StatusRow
                label="Key"
                value={keys.active > 0 ? `${keys.active} active` : 'None yet'}
                ok={keys.active > 0}
              />
              <StatusRow
                label="Routing"
                value="Automatic failover on"
                ok
              />
              <StatusRow
                label="Plan"
                value={planName}
                ok
              />
            </dl>
          </div>
        </div>
      </section>

      {/* ---------------------------------------------- usage at a glance */}
      <section
        className="rounded-2xl border overflow-hidden"
        style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
        aria-labelledby="usage-heading"
      >
        <div className="grid lg:grid-cols-[1fr_300px]">
          <div className="p-6 sm:p-7">
            <h2 id="usage-heading" className="font-display text-[17px] font-semibold tracking-tight">
              Usage at a glance
            </h2>
            <p className="text-[13px] mt-1 mb-5" style={{ color: 'var(--text-secondary)' }}>
              Monitor your balance, your token spend, and your request volume.
            </p>

            <div className="grid sm:grid-cols-3 gap-3">
              <MetricCard
                icon={Activity}
                label="Tokens used"
                value={formatTokens(usedTokens)}
                caption={`of ${formatTokens(monthlyTokens)} this month`}
                color={barColor}
                fraction={fraction}
              />
              <MetricCard
                icon={Sparkles}
                label="Calls made"
                value={formatNumber(quota?.usedRequests ?? 0)}
                caption="requests this period"
                color="var(--accent)"
              />
              <MetricCard
                icon={TrendingUp}
                label="Recent latency"
                value={
                  requests.length > 0
                    ? `${Math.round(requests.reduce((sum, r) => sum + r.latencyMs, 0) / requests.length)}ms`
                    : '—'
                }
                caption="average of your last calls"
                color="#22c55e"
              />
            </div>
          </div>

          {/* the balance */}
          <div
            className="p-6 sm:p-7 border-t lg:border-t-0 lg:border-l flex flex-col"
            style={{ borderColor: 'var(--border-color)' }}
          >
            <div className="flex items-center justify-between gap-3 mb-3">
              <h3 className="text-[13px] font-medium">Tokens remaining</h3>
              <span className="inline-flex items-center gap-1.5 text-[11px]">
                <span
                  className="w-1.5 h-1.5 rounded-full"
                  style={{ background: fraction >= 1 ? '#f43f5e' : '#22c55e' }}
                />
                {fraction >= 1 ? 'Used up' : 'Healthy'}
              </span>
            </div>

            <p className="font-display text-4xl font-semibold tabular-nums leading-none mb-1">
              {formatTokens(remainingTokens)}
            </p>
            <p className="text-[12px] mb-6" style={{ color: 'var(--text-secondary)' }}>
              on the {planName} plan
              {quota?.bonusTokens
                ? ` (includes +${formatTokens(quota.bonusTokens)} wallet & bonus)`
                : ''}
            </p>

            <div
              className="h-2 w-full rounded-full overflow-hidden mb-6"
              style={{ background: 'var(--border-subtle)' }}
              role="progressbar"
              aria-valuenow={Math.round(fraction * 100)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Monthly token allowance used"
            >
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{ width: `${Math.round(fraction * 100)}%`, background: barColor }}
              />
            </div>

            <Link
              href="/billing"
              className="mt-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-[13px] font-medium transition-all duration-200 hover:brightness-110"
              style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
            >
              Manage plan
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      {/* ------------------------------------------ wallet & 50M bonus banner */}
      <section
        className="rounded-2xl border p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
        style={{
          borderColor: 'var(--border-strong)',
          background: 'linear-gradient(135deg, var(--accent-subtle), var(--bg-surface))',
        }}
        aria-label="Wallet and rewards"
      >
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider mb-1.5" style={{ color: 'var(--accent)' }}>
            <Sparkles className="w-3.5 h-3.5" />
            Reserve &amp; Bonus Tokens
          </div>
          <h2 className="font-display text-lg font-semibold tracking-tight">
            Unlock +50,000,000 tokens with Telegram Verification
          </h2>
          <p className="text-[13px] mt-1 max-w-2xl" style={{ color: 'var(--text-secondary)' }}>
            Verify your Telegram account for 50M free-tier tokens, invite friends for +5M tokens each, or top up your pay-as-you-go wallet so requests keep running when plan tokens finish.
            {quota?.bonusTokens ? ` Current reserve: ${formatTokens(quota.bonusTokens)} bonus tokens.` : ''}
          </p>
        </div>
        <Link
          href="/dashboard/wallet"
          className="shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-[13px] font-medium transition-all duration-200 hover:brightness-110"
          style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
        >
          Open Wallet &amp; Rewards
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </Link>
      </section>

      {/* ------------------------------------------ recommended actions */}
      <section aria-labelledby="actions-heading">
        <h2 id="actions-heading" className="font-display text-[17px] font-semibold tracking-tight mb-3">
          Recommended actions
        </h2>
        <div className="grid sm:grid-cols-3 gap-3">
          {actions.map((action) => {
            const Icon = action.icon;
            return (
              <Link
                key={action.title}
                href={action.href}
                className="rounded-2xl border p-4 flex items-start gap-3 transition-colors"
                style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
              >
                <span
                  className="shrink-0 w-8 h-8 rounded-lg flex items-center justify-center"
                  style={{ background: 'var(--accent-subtle)', color: 'var(--accent)' }}
                >
                  <Icon className="w-4 h-4" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block text-[13px] font-medium">{action.title}</span>
                  <span
                    className="block text-[12px] mt-0.5 leading-relaxed"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {action.body}
                  </span>
                </span>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function StatusRow({ label, value, ok }: { label: string; value: string; ok: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
        {label}
      </dt>
      <dd className="flex items-center gap-1.5 text-[12px] font-medium">
        <span
          className="w-1.5 h-1.5 rounded-full"
          style={{ background: ok ? '#22c55e' : 'var(--text-muted)' }}
        />
        {value}
      </dd>
    </div>
  );
}

function MetricCard({
  icon: Icon,
  label,
  value,
  caption,
  color,
  fraction,
}: {
  icon: typeof Activity;
  label: string;
  value: string;
  caption: string;
  color: string;
  fraction?: number;
}) {
  return (
    <div
      className="rounded-xl border p-4"
      style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}
    >
      <div className="flex items-center gap-2 mb-3">
        <Icon className="w-3.5 h-3.5" style={{ color }} aria-hidden="true" />
        <span className="text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
          {label}
        </span>
      </div>
      <p className="font-display text-2xl font-semibold tabular-nums leading-none mb-1.5">
        {value}
      </p>
      <p className="text-[11px] mb-3" style={{ color: 'var(--text-muted)' }}>
        {caption}
      </p>
      {fraction !== undefined && (
        <div
          className="h-1 w-full rounded-full overflow-hidden"
          style={{ background: 'var(--border-subtle)' }}
        >
          <div
            className="h-full rounded-full"
            style={{ width: `${Math.round(fraction * 100)}%`, background: color }}
          />
        </div>
      )}
    </div>
  );
}
