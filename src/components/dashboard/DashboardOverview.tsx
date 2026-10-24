'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowRight,
  BookOpen,
  Check,
  Copy,
  Gauge,
  KeyRound,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Wallet,
  Zap,
} from 'lucide-react';
import { fetchUsage, getCachedUsage } from './api';
import { formatLatency, formatNumber, formatTimestamp } from './format';
import { FailoverBadge, StatusBadge } from './StatusBadge';
import { useDashboardSession } from './DashboardSessionProvider';
import type { QuotaSnapshot, RequestLogEntry } from './types';

interface AccountInfo {
  id: string;
  email: string | null;
  name: string | null;
  role: string;
  plan: string;
  isAdmin: boolean;
}

const PLAN_NAMES: Record<string, string> = {
  free: 'Free',
  starter: 'Starter',
  pro: 'Pro',
  business: 'Business',
  scale: 'Scale',
  enterprise: 'Enterprise',
};

function usedFraction(used: number, limit: number | null): number {
  if (limit === null || limit <= 0) return 0;
  return Math.min(1, used / limit);
}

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

  const initialCached = getCachedUsage();
  const [quota, setQuota] = useState<QuotaSnapshot | null>(initialCached?.quota ?? null);
  const [requests, setRequests] = useState<RequestLogEntry[]>(
    initialCached ? initialCached.requests.slice(0, 6) : []
  );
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
        fetchUsage(token, 30).catch(() => null),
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
        setRequests(usage.requests.slice(0, 6));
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

    // Auto-refresh usage every 10s and when tab regains focus so usage updates live
    const refreshUsageOnly = async () => {
      try {
        const fresh = await fetchUsage(token, 30);
        if (!cancelled && fresh) {
          setQuota(fresh.quota);
          setRequests(fresh.requests.slice(0, 6));
        }
      } catch {
        // Ignore transient background refresh error
      }
    };

    const interval = setInterval(refreshUsageOnly, 10_000);
    const onFocus = () => {
      if (document.visibilityState === 'visible') {
        void refreshUsageOnly();
      }
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);

    return () => {
      cancelled = true;
      clearInterval(interval);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [token]);

  const usedTokens = quota?.usedTokens ?? 0;
  const remainingTokens = quota ? quota.remainingTokens : undefined;
  const monthlyTokens = quota ? quota.monthlyTokens : undefined;
  const bonusTokens = quota?.bonusTokens ?? 0;
  const walletDollars = ((quota?.walletBalanceCents ?? 0) / 100).toFixed(2);
  const fraction = usedFraction(usedTokens, monthlyTokens ?? null);
  const planName = PLAN_NAMES[quota?.planSlug ?? 'free'] ?? 'Free';

  const displayName =
    account?.name?.trim() ||
    (account?.email ? account.email.split('@')[0] : 'Developer');

  const dayOfMonth = Math.max(1, new Date().getUTCDate());
  const avgDailyTokens = Math.round(usedTokens / dayOfMonth);

  const siteUrl =
    typeof window !== 'undefined'
      ? window.location.origin
      : process.env.NEXT_PUBLIC_SITE_URL || 'https://obasi-ai.vercel.app';

  const curl = `curl ${siteUrl}/api/v1/chat/completions \\
  -H "Authorization: Bearer aether_live_..." \\
  -H "Content-Type: application/json" \\
  -d '{"model":"aether-llama-3-3-70b","messages":[{"role":"user","content":"Hello"}]}'`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(curl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="space-y-7 pb-16">
      {/* Greeting Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight">
            Hello, {displayName} <span aria-hidden="true">👋</span>
          </h1>
          <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
            Here&apos;s an overview of your Aether account today.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              if (typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('aether:open-announcements'));
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition-all hover:opacity-95"
            style={{
              borderColor: 'rgba(16, 185, 129, 0.4)',
              background: 'rgba(16, 185, 129, 0.12)',
              color: '#10b981',
            }}
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            56 Models Live
            <span className="px-1.5 py-0.2 rounded text-[9.5px] bg-[#10b981]/25 font-bold uppercase tracking-wider">
              New
            </span>
          </button>
          <Link
            href="/chat"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-medium transition-colors hover:bg-[var(--bg-surface)]"
            style={{ borderColor: 'var(--border-color)', color: 'var(--text-primary)' }}
          >
            <Zap className="w-3.5 h-3.5" style={{ color: '#42cf8c' }} aria-hidden="true" />
            AI Chat
          </Link>
          <Link
            href="/docs"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors hover:opacity-90"
            style={{
              borderColor: 'rgba(66, 207, 140, 0.35)',
              background: 'rgba(66, 207, 140, 0.1)',
              color: '#42cf8c',
            }}
          >
            <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
            Docs
          </Link>
        </div>
      </div>

      {/* 4 Top Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Wallet & Bonus */}
        <div
          className="rounded-2xl border p-5 flex flex-col justify-between"
          style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Wallet &amp; Bonus Pool
            </span>
            <span
              className="w-8 h-8 rounded-xl flex items-center justify-center"
              style={{ background: 'rgba(66, 207, 140, 0.12)', color: '#42cf8c' }}
            >
              <Wallet className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <div className="my-3">
            <div className="font-display text-2xl sm:text-3xl font-semibold tabular-nums">
              +{formatAllowance(bonusTokens)}
            </div>
            <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
              Wallet: ${walletDollars} · Added to quota
            </p>
          </div>
          <Link
            href="/dashboard/wallet"
            className="inline-flex items-center gap-1 text-xs font-semibold transition-opacity hover:opacity-85"
            style={{ color: '#42cf8c' }}
          >
            Claim +50M / Top up <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        </div>

        {/* Card 2: Tokens Remaining */}
        <div
          className="rounded-2xl border p-5 flex flex-col justify-between"
          style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Tokens remaining
            </span>
            <span
              className="w-8 h-8 rounded-xl flex items-center justify-center"
              style={{ background: 'rgba(59, 130, 246, 0.12)', color: '#60a5fa' }}
            >
              <TrendingUp className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <div className="my-3">
            <div className="font-display text-2xl sm:text-3xl font-semibold tabular-nums">
              {formatAllowance(remainingTokens)}
            </div>
            <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
              of {formatAllowance(monthlyTokens)} total pool
            </p>
          </div>
          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Plan + Wallet combined
          </span>
        </div>

        {/* Card 3: Requests · 30 days */}
        <div
          className="rounded-2xl border p-5 flex flex-col justify-between"
          style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Requests · 30 days
            </span>
            <span
              className="w-8 h-8 rounded-xl flex items-center justify-center"
              style={{ background: 'rgba(66, 207, 140, 0.12)', color: '#42cf8c' }}
            >
              <Activity className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <div className="my-3">
            <div className="font-display text-2xl sm:text-3xl font-semibold tabular-nums">
              {formatNumber(quota?.usedRequests ?? 0)}
            </div>
            <p className="text-xs mt-1 tabular-nums" style={{ color: 'var(--text-muted)' }}>
              {formatNumber(usedTokens)} tokens consumed
            </p>
          </div>
          <Link
            href="/dashboard/usage"
            className="inline-flex items-center gap-1 text-xs font-medium transition-opacity hover:opacity-80"
            style={{ color: 'var(--text-secondary)' }}
          >
            ↗ View usage chart
          </Link>
        </div>

        {/* Card 4: Avg Daily Tokens */}
        <div
          className="rounded-2xl border p-5 flex flex-col justify-between"
          style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Avg tokens / day
            </span>
            <span
              className="w-8 h-8 rounded-xl flex items-center justify-center"
              style={{ background: 'rgba(66, 207, 140, 0.12)', color: '#42cf8c' }}
            >
              <Gauge className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <div className="my-3">
            <div className="font-display text-2xl sm:text-3xl font-semibold tabular-nums">
              {formatAllowance(avgDailyTokens)}
            </div>
            <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
              {keys.active} active API {keys.active === 1 ? 'key' : 'keys'}
            </p>
          </div>
          <Link
            href="/dashboard/api-keys"
            className="inline-flex items-center gap-1 text-xs font-medium transition-opacity hover:opacity-80"
            style={{ color: 'var(--text-secondary)' }}
          >
            Manage keys →
          </Link>
        </div>
      </div>

      {/* 2-Column Main Split: Usage Allowance + Unlock Rewards/Pro */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_1fr] gap-5">
        {/* Usage Allowance Card */}
        <div
          className="rounded-2xl border p-5 sm:p-6 flex flex-col justify-between space-y-5"
          style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-base font-semibold">Usage allowance</h2>
              </div>
              <span
                className="text-[10px] font-mono uppercase tracking-wider px-2.5 py-0.5 rounded-md font-semibold"
                style={{
                  background: 'rgba(66, 207, 140, 0.14)',
                  color: '#42cf8c',
                  border: '1px solid rgba(66, 207, 140, 0.28)',
                }}
              >
                {planName} PLAN
              </span>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-2">
                <span className="font-medium">Combined Plan + Wallet Token Pool</span>
                <span style={{ color: 'var(--text-muted)' }}>resets daily at 00:00 UTC</span>
              </div>
              <div
                className="h-2.5 w-full rounded-full overflow-hidden"
                style={{ background: 'var(--border-subtle)' }}
              >
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${Math.min(100, Math.max(fraction > 0 ? 2 : 0, Math.round(fraction * 100)))}%`,
                    background: '#42cf8c',
                  }}
                />
              </div>
              <div className="flex items-center justify-between text-xs mt-2 tabular-nums" style={{ color: 'var(--text-muted)' }}>
                <span>
                  {formatNumber(usedTokens)} / {formatAllowance(monthlyTokens)}
                </span>
                <span>{Math.round(fraction * 100)}%</span>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t space-y-1.5" style={{ borderColor: 'var(--border-subtle)' }}>
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium">Wallet &amp; Bonus Tokens Added</span>
              <span className="font-mono font-semibold tabular-nums" style={{ color: '#42cf8c' }}>
                +{formatNumber(bonusTokens)} tokens
              </span>
            </div>
            <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
              <span>Telegram (+50M), Referrals (+5M), and Vouchers</span>
              <span>Wallet: ${walletDollars}</span>
            </div>
          </div>
        </div>

        {/* Unlock Rewards / Pro Card */}
        <div
          className="rounded-2xl border p-5 sm:p-6 flex flex-col justify-between space-y-5"
          style={{
            borderColor: 'rgba(66, 207, 140, 0.32)',
            background: 'linear-gradient(145deg, rgba(66, 207, 140, 0.11), rgba(14, 14, 18, 0.94))',
          }}
        >
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              <span
                className="w-8 h-8 rounded-xl flex items-center justify-center"
                style={{ background: 'rgba(66, 207, 140, 0.18)', color: '#42cf8c' }}
              >
                <Sparkles className="w-4 h-4" aria-hidden="true" />
              </span>
              <h2 className="font-display text-base font-semibold">
                Claim +55M Free Tokens &amp; Pro Access
              </h2>
            </div>

            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              Higher token ceilings, every frontier model, and smart multi-provider routing — added directly into your usage quota.
            </p>

            <ul className="space-y-2 text-xs pt-1">
              <li className="flex items-center gap-2">
                <Check className="w-3.5 h-3.5 shrink-0" style={{ color: '#42cf8c' }} />
                <span>+50,000,000 free tokens via Telegram Verification</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-3.5 h-3.5 shrink-0" style={{ color: '#42cf8c' }} />
                <span>+5,000,000 bonus tokens for every friend you refer</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-3.5 h-3.5 shrink-0" style={{ color: '#42cf8c' }} />
                <span>Strict model error reporting &amp; smart auto-routing</span>
              </li>
            </ul>
          </div>

          <div className="flex items-center justify-between gap-3 pt-2">
            <div>
              <span className="text-xs" style={{ color: 'var(--text-muted)' }}>Instant credit</span>
              <div className="font-display text-lg font-semibold">+50M Tokens</div>
            </div>
            <Link
              href="/dashboard/wallet"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold transition-opacity hover:opacity-90"
              style={{ background: '#42cf8c', color: '#06120c' }}
            >
              Open Wallet &amp; Referrals
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>

      {/* Quick Start cURL + Recent Requests */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.2fr] gap-5">
        <div
          className="rounded-2xl border p-5 sm:p-6 flex flex-col justify-between space-y-4"
          style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
        >
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4" style={{ color: '#42cf8c' }} />
                <h2 className="font-display text-sm font-semibold">First API request</h2>
              </div>
              <button
                type="button"
                onClick={copy}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium"
                style={{ borderColor: 'var(--border-color)', color: 'var(--text-secondary)' }}
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            <pre
              className="rounded-xl border p-3.5 text-[11.5px] font-mono overflow-x-auto leading-relaxed"
              style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)', color: 'var(--text-secondary)' }}
            >
              <code>{curl}</code>
            </pre>
          </div>

          <div className="flex items-center justify-between text-xs pt-2 border-t" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5" style={{ color: '#42cf8c' }} />
              OpenAI &amp; Anthropic SDK compatible
            </span>
            <Link href="/playground" className="font-semibold" style={{ color: '#42cf8c' }}>
              Try in Playground →
            </Link>
          </div>
        </div>

        {/* Recent Requests */}
        <div
          className="rounded-2xl border p-5 sm:p-6 flex flex-col justify-between"
          style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
        >
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2 className="font-display text-sm font-semibold">Recent requests</h2>
              <Link href="/dashboard/usage" className="text-xs font-medium" style={{ color: '#42cf8c' }}>
                Full log →
              </Link>
            </div>

            {requests.length === 0 ? (
              <div className="py-10 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                No requests recorded yet. Send a message in Chat or Playground to see live telemetry.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr style={{ color: 'var(--text-muted)' }}>
                      <th className="text-left font-mono uppercase text-[10px] pb-2">Model</th>
                      <th className="text-left font-mono uppercase text-[10px] pb-2">Status</th>
                      <th className="text-right font-mono uppercase text-[10px] pb-2">Tokens</th>
                      <th className="text-right font-mono uppercase text-[10px] pb-2">Latency</th>
                      <th className="text-right font-mono uppercase text-[10px] pb-2">Time</th>
                    </tr>
                  </thead>
                  <tbody>
                    {requests.map((r) => (
                      <tr key={r.id} style={{ borderTop: '1px solid var(--border-subtle)' }}>
                        <td className="py-2 pr-2 font-mono truncate max-w-[160px]">{r.modelSlug}</td>
                        <td className="py-2 pr-2">
                          <span className="inline-flex items-center gap-1">
                            <StatusBadge status={r.status} />
                            {r.fallbackTriggered && <FailoverBadge />}
                          </span>
                        </td>
                        <td className="py-2 pr-2 text-right tabular-nums">{formatNumber(r.totalTokens)}</td>
                        <td className="py-2 pr-2 text-right tabular-nums" style={{ color: 'var(--text-muted)' }}>
                          {formatLatency(r.latencyMs)}
                        </td>
                        <td className="py-2 text-right whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>
                          {formatTimestamp(r.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
