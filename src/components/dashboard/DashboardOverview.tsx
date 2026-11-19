'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Circle,
  Code2,
  Copy,
  KeyRound,
  MessageSquare,
  Plus,
  ShieldCheck,
  X,
} from 'lucide-react';
import { fetchUsage, getCachedUsage } from './api';
import { formatLatency, formatNumber, formatTimestamp } from './format';
import { FailoverBadge, StatusBadge } from './StatusBadge';
import { DailyTokenChart } from './DailyTokenChart';
import { RequestDetail } from '@/components/gateway/RequestDetail';
import { useDashboardSession } from './DashboardSessionProvider';
import type { DailyUsagePoint, QuotaSnapshot, RequestLogEntry } from './types';

interface AccountInfo {
  id: string;
  email: string | null;
  name: string | null;
  role: string;
  plan: string;
  isAdmin: boolean;
}

type QuickstartLang = 'curl' | 'js' | 'python';

const PLAN_NAMES: Record<string, string> = {
  free: 'Free',
  starter: 'Starter',
  pro: 'Pro',
  business: 'Business',
  scale: 'Scale',
  enterprise: 'Enterprise',
  unlimited: 'Unlimited',
};

const ONBOARDING_STORAGE_KEY = 'aether.onboarding.dismissed';

function usedFraction(used: number, limit: number | null | undefined): number {
  if (limit === null || limit === undefined || limit <= 0) return 0;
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
  const [daily, setDaily] = useState<DailyUsagePoint[]>(initialCached?.daily ?? []);
  const [requests, setRequests] = useState<RequestLogEntry[]>(
    initialCached ? initialCached.requests.slice(0, 6) : []
  );
  const [account, setAccount] = useState<AccountInfo | null>(null);
  const [keys, setKeys] = useState<{
    total: number;
    active: number;
    primaryName?: string;
    primaryPrefix?: string;
  }>({ total: 0, active: 0 });
  const [modelStats, setModelStats] = useState<{ total: number; free: number }>({ total: 0, free: 0 });
  const [selectedRequest, setSelectedRequest] = useState<RequestLogEntry | null>(null);
  const [quickLang, setQuickLang] = useState<QuickstartLang>('curl');
  const [copied, setCopied] = useState(false);
  const [onboardingDismissed, setOnboardingDismissed] = useState(true);

  useEffect(() => {
    try {
      setOnboardingDismissed(localStorage.getItem(ONBOARDING_STORAGE_KEY) === '1');
    } catch {
      setOnboardingDismissed(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/announcements/models')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { totalModels?: number; freeModels?: number } | null) => {
        if (!cancelled && data && typeof data.totalModels === 'number') {
          setModelStats({
            total: data.totalModels,
            free: typeof data.freeModels === 'number' ? data.freeModels : 0,
          });
        }
      })
      .catch(() => {
        // Live model count is optional on transient read failures
      });
    return () => {
      cancelled = true;
    };
  }, []);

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
          // Will retry on wallet/rewards page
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
        setDaily(usage.daily);
        setRequests(usage.requests.slice(0, 6));
      }
      if (me?.data) setAccount(me.data as AccountInfo);
      if (keyList?.data) {
        const list = keyList.data as Array<{
          name?: string;
          keyPrefix?: string;
          revokedAt: string | null;
        }>;
        const activeKeys = list.filter((key) => !key.revokedAt);
        setKeys({
          total: list.length,
          active: activeKeys.length,
          primaryName: activeKeys[0]?.name,
          primaryPrefix: activeKeys[0]?.keyPrefix,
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
          setDaily(fresh.daily);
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
  const dailyLimit = quota ? quota.dailyTokens : undefined;
  const dailyUsed = quota?.dailyUsedTokens ?? 0;
  const dailyRemaining = quota ? quota.remainingDailyTokens : undefined;
  const bonusTokens = quota?.bonusTokens ?? 0;
  const walletCents = quota?.walletBalanceCents ?? 0;
  const walletDollars = (walletCents / 100).toFixed(2);
  const planSlug = quota?.planSlug ?? 'free';
  const planName = PLAN_NAMES[planSlug] ?? 'Free';
  const paidModelsUnlocked = planSlug !== 'free' || walletCents > 0;

  // For Free plans, overall allowance reflects sign-up grant + bonus pool (lifetime usage)
  const overallUsed =
    planSlug === 'free' && quota ? quota.signupUsedTokens : usedTokens;
  const overallFraction = usedFraction(overallUsed, monthlyTokens ?? null);
  const dailyFraction = usedFraction(dailyUsed, dailyLimit ?? null);

  const dayOfMonth = Math.max(1, new Date().getUTCDate());
  const avgDailyTokens = Math.round(usedTokens / dayOfMonth);

  const siteUrl =
    typeof window !== 'undefined'
      ? window.location.origin
      : process.env.NEXT_PUBLIC_SITE_URL || 'https://obasi-ai.vercel.app';
  const keyPlaceholder = keys.primaryPrefix ? `${keys.primaryPrefix}...` : 'aether_live_...';

  const snippets: Record<QuickstartLang, string> = {
    curl: `curl ${siteUrl}/api/v1/chat/completions \\
  -H "Authorization: Bearer ${keyPlaceholder}" \\
  -H "Content-Type: application/json" \\
  -d '{"model":"aether-llama-3-3-70b","messages":[{"role":"user","content":"Hello"}]}'`,
    js: `import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "${siteUrl}/api/v1",
  apiKey: process.env.AETHER_API_KEY, // ${keyPlaceholder}
});

const res = await client.chat.completions.create({
  model: "aether-llama-3-3-70b",
  messages: [{ role: "user", content: "Hello" }],
});`,
    python: `from openai import OpenAI

client = OpenAI(
    base_url="${siteUrl}/api/v1",
    api_key="${keyPlaceholder}",
)

res = client.chat.completions.create(
    model="aether-llama-3-3-70b",
    messages=[{"role": "user", "content": "Hello"}],
)`,
  };

  const activeSnippet = snippets[quickLang];

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(activeSnippet);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const dismissOnboarding = () => {
    setOnboardingDismissed(true);
    try {
      localStorage.setItem(ONBOARDING_STORAGE_KEY, '1');
    } catch {
      // Ignore storage error
    }
  };

  const reopenOnboarding = () => {
    setOnboardingDismissed(false);
    try {
      localStorage.removeItem(ONBOARDING_STORAGE_KEY);
    } catch {
      // Ignore storage error
    }
  };

  const stepHasKey = keys.active > 0;
  const stepSentRequest = (quota?.usedRequests ?? 0) > 0;
  const stepHasBonus = bonusTokens > 0;
  const allStepsDone = stepHasKey && stepSentRequest && stepHasBonus;
  const completedSteps = [stepHasKey, stepSentRequest, stepHasBonus].filter(Boolean).length;

  return (
    <div className="space-y-6 pb-10">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
            {planName} tier · {paidModelsUnlocked ? 'Free + metered models unlocked' : 'Free models active'}
            {account?.email ? ` · ${account.email}` : ''}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-medium tracking-[-0.02em] mt-1">
            Overview
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onboardingDismissed && !allStepsDone && (
            <button
              type="button"
              onClick={reopenOnboarding}
              className="btn btn-sm"
            >
              <CheckCircle2 className="w-4 h-4" strokeWidth={1.5} style={{ color: 'var(--accent)' }} aria-hidden="true" />
              <span>Setup guide ({completedSteps}/3)</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              if (typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('aether:open-announcements'));
              }
            }}
            className="btn btn-sm"
          >
            <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: 'var(--success)' }} aria-hidden="true" />
            <span>{modelStats.total > 0 ? `${modelStats.total} live models` : 'Live models'}</span>
            {modelStats.free > 0 && (
              <span className="font-mono text-xs" style={{ color: 'var(--text-muted)' }}>
                · {modelStats.free} free
              </span>
            )}
          </button>

          <Link href="/chat" className="btn btn-sm">
            <MessageSquare className="w-4 h-4" strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
            AI chat
          </Link>

          <Link href="/code" className="btn btn-sm">
            <Code2 className="w-4 h-4" strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
            Code
          </Link>

          <Link href="/docs" className="hidden sm:inline-flex btn btn-sm">
            <BookOpen className="w-4 h-4" strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
            Docs
          </Link>

          <Link href="/dashboard/api-keys" className="btn btn-primary btn-sm">
            <Plus className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
            New API key
          </Link>
        </div>
      </div>

      {/* Onboarding checklist */}
      {!onboardingDismissed && !allStepsDone && (
        <section
          aria-label="Getting started checklist"
          className="aether-card p-5"
        >
          <div className="flex items-start justify-between gap-3 mb-4">
            <div>
              <div className="flex items-center gap-3">
                <h2 className="font-display text-sm font-medium">Getting started</h2>
                <span className="text-xs font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                  {completedSteps}/3 completed
                </span>
              </div>
              <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
                Send your first API request and expand your free token pool
              </p>
            </div>
            <button
              type="button"
              onClick={dismissOnboarding}
              className="p-1.5 rounded-lg transition-colors hover:bg-[var(--surface-raised)]"
              style={{ color: 'var(--text-muted)' }}
              aria-label="Dismiss getting started guide"
            >
              <X className="w-4 h-4" strokeWidth={1.5} />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <Link
              href="/dashboard/api-keys"
              className="flex items-start gap-3 rounded-xl border p-3.5 transition-colors hover:border-[var(--border-strong)]"
              style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}
            >
              {stepHasKey ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.5} style={{ color: 'var(--success)' }} />
              ) : (
                <Circle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} />
              )}
              <div className="min-w-0">
                <p className="text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
                  1. Create an API key
                </p>
                <p className="text-xs mt-0.5 leading-snug" style={{ color: 'var(--text-muted)' }}>
                  {stepHasKey ? `${keys.active} active key ready` : 'Generate a bearer token'}
                </p>
              </div>
            </Link>

            <Link
              href="/chat"
              className="flex items-start gap-3 rounded-xl border p-3.5 transition-colors hover:border-[var(--border-strong)]"
              style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}
            >
              {stepSentRequest ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.5} style={{ color: 'var(--success)' }} />
              ) : (
                <Circle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} />
              )}
              <div className="min-w-0">
                <p className="text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
                  2. Send a test prompt
                </p>
                <p className="text-xs mt-0.5 leading-snug" style={{ color: 'var(--text-muted)' }}>
                  {stepSentRequest ? `${formatNumber(quota?.usedRequests ?? 0)} requests sent` : 'Try any free model in AI chat'}
                </p>
              </div>
            </Link>

            <Link
              href="/dashboard/rewards"
              className="flex items-start gap-3 rounded-xl border p-3.5 transition-colors hover:border-[var(--border-strong)]"
              style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}
            >
              {stepHasBonus ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.5} style={{ color: 'var(--success)' }} />
              ) : (
                <Circle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} />
              )}
              <div className="min-w-0">
                <p className="text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
                  3. Unlock +50M free tokens
                </p>
                <p className="text-xs mt-0.5 leading-snug" style={{ color: 'var(--text-muted)' }}>
                  {stepHasBonus ? `+${formatAllowance(bonusTokens)} bonus active` : 'Verify Telegram or share referrals'}
                </p>
              </div>
            </Link>
          </div>
        </section>
      )}

      {/* 4 Pure Numeric Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Tokens Remaining */}
        <div className="aether-card p-5 flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
              Tokens remaining
            </p>
            <div className="font-display text-2xl sm:text-3xl font-medium tracking-[-0.02em] tabular-nums mt-2">
              {formatAllowance(remainingTokens)}
            </div>
            <p className="text-xs mt-1 tabular-nums" style={{ color: 'var(--text-muted)' }}>
              {monthlyTokens === null
                ? 'No monthly token cap'
                : `of ${formatAllowance(monthlyTokens)} allowance`}
            </p>
          </div>
          <div className="flex items-center justify-between text-xs pt-3 mt-4 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
            <span className="tabular-nums" style={{ color: 'var(--text-muted)' }}>
              Today left: <span className="font-medium" style={{ color: 'var(--text-primary)' }}>{formatAllowance(dailyRemaining)}</span>
            </span>
            <Link href="/dashboard/usage" className="font-medium" style={{ color: 'var(--accent)' }}>
              Details →
            </Link>
          </div>
        </div>

        {/* Card 2: Wallet Balance */}
        <div className="aether-card p-5 flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
              Wallet &amp; reserve
            </p>
            <div className="flex items-baseline gap-2 mt-2">
              <span className="font-display text-2xl sm:text-3xl font-medium tracking-[-0.02em] tabular-nums">
                ${walletDollars}
              </span>
              {bonusTokens > 0 && (
                <span className="text-xs font-mono tabular-nums" style={{ color: 'var(--success)' }}>
                  +{formatAllowance(bonusTokens)}
                </span>
              )}
            </div>
            <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
              {walletCents > 0
                ? 'Unlocks metered models'
                : 'Top up $1+ for metered models'}
            </p>
          </div>
          <div className="flex items-center justify-between text-xs pt-3 mt-4 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
            <Link href="/dashboard/rewards" className="font-medium" style={{ color: 'var(--accent)' }}>
              +50M rewards
            </Link>
            <Link href="/dashboard/wallet" className="font-medium" style={{ color: 'var(--text-secondary)' }}>
              Top up →
            </Link>
          </div>
        </div>

        {/* Card 3: Requests (30 days) */}
        <div className="aether-card p-5 flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
              Requests (30d)
            </p>
            <div className="font-display text-2xl sm:text-3xl font-medium tracking-[-0.02em] tabular-nums mt-2">
              {formatNumber(quota?.usedRequests ?? 0)}
            </div>
            <p className="text-xs mt-1 tabular-nums" style={{ color: 'var(--text-muted)' }}>
              {formatNumber(usedTokens)} tokens spent this month
            </p>
          </div>
          <div className="flex items-center justify-between text-xs pt-3 mt-4 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
            <span className="tabular-nums" style={{ color: 'var(--text-muted)' }}>
              Avg {formatAllowance(avgDailyTokens)} / day
            </span>
            <Link href="/dashboard/usage" className="font-medium" style={{ color: 'var(--accent)' }}>
              View logs →
            </Link>
          </div>
        </div>

        {/* Card 4: Active API Keys */}
        <div className="aether-card p-5 flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
              API credentials
            </p>
            <div className="font-display text-2xl sm:text-3xl font-medium tracking-[-0.02em] tabular-nums mt-2">
              {keys.active} {keys.active === 1 ? 'key' : 'keys'}
            </div>
            <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
              {keys.active > 0
                ? 'Active keys on v1/chat'
                : 'Create a key to call the API'}
            </p>
          </div>
          <div className="flex items-center justify-between text-xs pt-3 mt-4 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
            <span className="tabular-nums" style={{ color: 'var(--text-muted)' }}>
              {keys.total} total created
            </span>
            <Link href="/dashboard/api-keys" className="font-medium" style={{ color: 'var(--accent)' }}>
              Manage keys →
            </Link>
          </div>
        </div>
      </div>

      {/* Main Split: Dominant Traffic Chart + Narrower Allowances */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.55fr_1fr] gap-5 items-stretch">
        <section className="aether-card p-5 sm:p-6 min-w-0 flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="font-display text-base font-medium">Recent traffic</h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                Daily tokens, requests, and errors across your workspace
              </p>
            </div>
            <Link href="/dashboard/usage" className="text-xs font-medium" style={{ color: 'var(--accent)' }}>
              Usage explorer →
            </Link>
          </div>
          <DailyTokenChart points={daily} compact />
        </section>

        <section className="aether-card p-5 sm:p-6 flex flex-col justify-between space-y-5 min-w-0">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-medium">Allowances</h2>
                <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  Daily burst ceiling and overall token pool
                </p>
              </div>
              <span className="text-xs font-mono shrink-0" style={{ color: 'var(--text-muted)' }}>
                {planName} tier
              </span>
            </div>

            {/* Bar 1: Daily Burst Ceiling */}
            {dailyLimit !== null && dailyLimit !== undefined && (
              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-medium">Daily limit</span>
                  <span style={{ color: 'var(--text-muted)' }}>Resets 00:00 UTC</span>
                </div>
                <div
                  className="h-2 w-full rounded-full overflow-hidden"
                  style={{ background: 'var(--surface-raised)' }}
                >
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.min(100, Math.max(dailyFraction > 0 ? 2 : 0, Math.round(dailyFraction * 100)))}%`,
                      background:
                        dailyFraction >= 0.9
                          ? 'var(--danger)'
                          : dailyFraction >= 0.75
                          ? 'var(--warning)'
                          : 'var(--accent)',
                    }}
                  />
                </div>
                <div className="flex items-center justify-between text-xs mt-1.5 tabular-nums" style={{ color: 'var(--text-muted)' }}>
                  <span>
                    {formatNumber(dailyUsed)} / {formatAllowance(dailyLimit)}
                  </span>
                  <span>{Math.round(dailyFraction * 100)}% used</span>
                </div>
              </div>
            )}

            {/* Bar 2: Overall Sign-up / Monthly Token Pool */}
            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="font-medium">
                  {planSlug === 'free'
                    ? 'Free grant + bonus reserve'
                    : 'Monthly plan allowance'}
                </span>
                <span style={{ color: 'var(--text-muted)' }}>
                  {monthlyTokens === null
                    ? 'Unlimited'
                    : planSlug === 'free'
                    ? 'Never expires'
                    : 'Monthly cycle'}
                </span>
              </div>
              <div
                className="h-2 w-full rounded-full overflow-hidden"
                style={{ background: 'var(--surface-raised)' }}
              >
                <div
                  className="h-full rounded-full"
                  style={{
                    width:
                      monthlyTokens === null
                        ? '12%'
                        : `${Math.min(100, Math.max(overallFraction > 0 ? 2 : 0, Math.round(overallFraction * 100)))}%`,
                    background:
                      overallFraction >= 0.9
                        ? 'var(--danger)'
                        : overallFraction >= 0.75
                        ? 'var(--warning)'
                        : 'var(--accent)',
                  }}
                />
              </div>
              <div className="flex items-center justify-between text-xs mt-1.5 tabular-nums" style={{ color: 'var(--text-muted)' }}>
                <span>
                  {monthlyTokens === null
                    ? `${formatNumber(usedTokens)} used this month`
                    : `${formatNumber(overallUsed)} / ${formatAllowance(monthlyTokens)}`}
                </span>
                <span>
                  {monthlyTokens === null
                    ? 'Unlimited'
                    : `${formatAllowance(remainingTokens)} left`}
                </span>
              </div>
            </div>

            <div
              className="rounded-xl border p-3.5 text-xs space-y-2"
              style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-main)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <span style={{ color: 'var(--text-muted)' }}>Model access</span>
                <span
                  className="font-mono text-xs"
                  style={{ color: paidModelsUnlocked ? 'var(--success)' : 'var(--text-primary)' }}
                >
                  {paidModelsUnlocked ? 'Free + metered unlocked' : 'Free models active'}
                </span>
              </div>
              <div className="flex items-center justify-between pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                <span style={{ color: 'var(--text-muted)' }}>Bonus &amp; wallet</span>
                <span className="font-mono font-medium tabular-nums" style={{ color: 'var(--text-primary)' }}>
                  +{formatAllowance(bonusTokens)} · ${walletDollars}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
            <Link href="/dashboard/rewards" className="btn btn-primary btn-sm flex-1">
              Claim +50M free
              <ArrowRight className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
            </Link>
            <Link href="/dashboard/wallet" className="btn btn-sm">
              Open wallet
            </Link>
          </div>
        </section>
      </div>

      {/* Multi-Language Quickstart + Recent Requests */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.2fr] gap-5">
        <div className="aether-card p-5 sm:p-6 flex flex-col justify-between space-y-4 min-w-0">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4" strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} />
                <h2 className="font-display text-sm font-medium">Quickstart snippet</h2>
              </div>

              <div className="flex items-center gap-2">
                <div
                  className="inline-flex rounded-lg border p-0.5 text-xs font-mono"
                  style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}
                  role="tablist"
                  aria-label="Quickstart language"
                >
                  {(
                    [
                      { id: 'curl', label: 'cURL' },
                      { id: 'js', label: 'JS / TS' },
                      { id: 'python', label: 'Python' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={quickLang === tab.id}
                      onClick={() => setQuickLang(tab.id)}
                      className="px-2.5 h-7 rounded-md font-medium transition-colors"
                      style={{
                        background: quickLang === tab.id ? 'var(--surface-raised)' : 'transparent',
                        color: quickLang === tab.id ? 'var(--accent)' : 'var(--text-muted)',
                      }}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={copy}
                  className="btn btn-sm"
                  style={{
                    borderColor: copied ? 'var(--success)' : 'var(--border-color)',
                    color: copied ? 'var(--success)' : 'var(--text-secondary)',
                  }}
                >
                  {copied ? <Check className="w-4 h-4" strokeWidth={1.5} /> : <Copy className="w-4 h-4" strokeWidth={1.5} />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>

            {keys.active === 0 ? (
              <div
                className="flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs"
                style={{
                  borderColor: 'var(--border-color)',
                  background: 'var(--bg-main)',
                  color: 'var(--text-primary)',
                }}
              >
                <span>No active API key yet</span>
                <Link href="/dashboard/api-keys" className="font-medium shrink-0" style={{ color: 'var(--accent)' }}>
                  Create key →
                </Link>
              </div>
            ) : keys.primaryPrefix ? (
              <div
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs"
                style={{
                  borderColor: 'var(--border-subtle)',
                  background: 'var(--bg-main)',
                  color: 'var(--text-secondary)',
                }}
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: 'var(--success)' }} />
                  <span className="truncate">
                    Active key: <span className="font-medium" style={{ color: 'var(--text-primary)' }}>{keys.primaryName || 'Default key'}</span>
                  </span>
                  <code className="font-mono text-xs px-1.5 py-0.5 rounded" style={{ background: 'var(--bg-surface)', color: 'var(--accent)' }}>
                    {keys.primaryPrefix}…
                  </code>
                </span>
                <Link href="/dashboard/api-keys" className="font-medium shrink-0" style={{ color: 'var(--accent)' }}>
                  Manage keys →
                </Link>
              </div>
            ) : null}

            <pre
              className="rounded-xl border p-3.5 text-xs font-mono overflow-x-auto leading-relaxed"
              style={{
                borderColor: 'var(--border-color)',
                background: 'var(--bg-code)',
                color: 'var(--text-primary)',
              }}
            >
              <code>{activeSnippet}</code>
            </pre>
          </div>

          <div
            className="flex flex-wrap items-center justify-between gap-2 text-xs pt-3 border-t"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
          >
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4" strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} />
              OpenAI SDK compatible
            </span>
            <Link href="/playground" className="font-medium" style={{ color: 'var(--accent)' }}>
              Test in Playground →
            </Link>
          </div>
        </div>

        {/* Recent Requests */}
        <div className="aether-card p-5 sm:p-6 flex flex-col justify-between min-w-0">
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="font-display text-sm font-medium">Recent requests</h2>
                <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  Click a row to inspect latency, token split, or errors
                </p>
              </div>
              <Link href="/dashboard/usage" className="text-xs font-medium shrink-0" style={{ color: 'var(--accent)' }}>
                Full log →
              </Link>
            </div>

            {requests.length === 0 ? (
              <div
                className="rounded-xl border border-dashed py-10 px-4 text-center space-y-3"
                style={{ borderColor: 'var(--border-color)' }}
              >
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  No requests recorded yet. Send a prompt in AI chat or Playground to view live logs.
                </p>
                <div className="flex items-center justify-center gap-2">
                  <Link href="/chat" className="btn btn-primary btn-sm">
                    Open AI chat
                  </Link>
                  <Link href="/playground" className="btn btn-sm">
                    Playground
                  </Link>
                </div>
              </div>
            ) : (
              <>
                {/* Desktop table */}
                <div className="hidden sm:block overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr style={{ color: 'var(--text-muted)' }}>
                        <th className="text-left font-medium text-xs pb-2">Model</th>
                        <th className="text-left font-medium text-xs pb-2">Status</th>
                        <th className="text-right font-medium text-xs pb-2">Tokens</th>
                        <th className="text-right font-medium text-xs pb-2">Latency</th>
                        <th className="text-right font-medium text-xs pb-2">Time</th>
                      </tr>
                    </thead>
                    <tbody>
                      {requests.map((r) => (
                        <tr
                          key={r.id}
                          onClick={() => setSelectedRequest(r)}
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setSelectedRequest(r);
                            }
                          }}
                          className="cursor-pointer transition-colors hover:bg-[var(--surface-raised)]"
                          style={{ borderTop: '1px solid var(--border-subtle)' }}
                        >
                          <td className="py-2.5 pr-2 font-mono truncate max-w-[165px]">{r.modelSlug}</td>
                          <td className="py-2.5 pr-2">
                            <span className="inline-flex items-center gap-1">
                              <StatusBadge status={r.status} />
                              {r.fallbackTriggered && <FailoverBadge />}
                            </span>
                          </td>
                          <td className="py-2.5 pr-2 text-right tabular-nums">{formatNumber(r.totalTokens)}</td>
                          <td className="py-2.5 pr-2 text-right tabular-nums" style={{ color: 'var(--text-muted)' }}>
                            {formatLatency(r.latencyMs)}
                          </td>
                          <td className="py-2.5 text-right whitespace-nowrap tabular-nums" style={{ color: 'var(--text-muted)' }}>
                            {formatTimestamp(r.createdAt)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile cards */}
                <ul className="sm:hidden space-y-2">
                  {requests.map((r) => (
                    <li key={r.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedRequest(r)}
                        className="w-full text-left rounded-xl border p-3 transition-colors hover:border-[var(--border-strong)]"
                        style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-main)' }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-medium truncate">{r.modelSlug}</span>
                          <StatusBadge status={r.status} />
                        </div>
                        <div className="flex items-center justify-between gap-2 text-xs mt-1.5 tabular-nums" style={{ color: 'var(--text-muted)' }}>
                          <span>{formatNumber(r.totalTokens)} tokens · {formatLatency(r.latencyMs)}</span>
                          <span>{formatTimestamp(r.createdAt)}</span>
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>
      </div>

      {selectedRequest ? (
        <RequestDetail
          request={{
            ...selectedRequest,
            createdAt:
              typeof selectedRequest.createdAt === 'string'
                ? selectedRequest.createdAt
                : new Date(selectedRequest.createdAt).toISOString(),
          }}
          onClose={() => setSelectedRequest(null)}
        />
      ) : null}
    </div>
  );
}
