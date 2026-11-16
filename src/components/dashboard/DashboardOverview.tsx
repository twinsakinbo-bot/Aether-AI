'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Circle,
  Copy,
  Gift,
  KeyRound,
  Plus,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Wallet,
  X,
  Zap,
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
        // Live model badge is optional on transient read failures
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

  const displayName =
    account?.name?.trim() ||
    (account?.email ? account.email.split('@')[0] : 'Developer');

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
    <div className="space-y-6 sm:space-y-7 pb-10">
      {/* Greeting Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span
              className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10.5px] font-mono uppercase tracking-wider font-semibold"
              style={{
                borderColor: 'var(--border-strong)',
                background: 'var(--accent-subtle)',
                color: 'var(--accent)',
              }}
            >
              {planName} Plan
            </span>
            <span
              className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-medium"
              style={
                paidModelsUnlocked
                  ? {
                      borderColor: 'color-mix(in srgb, var(--success) 35%, transparent)',
                      background: 'var(--success-subtle)',
                      color: 'var(--success)',
                    }
                  : {
                      borderColor: 'var(--border-color)',
                      background: 'var(--bg-surface)',
                      color: 'var(--text-muted)',
                    }
              }
            >
              {paidModelsUnlocked ? 'All models unlocked' : 'Free models active'}
            </span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight">
            Hello, {displayName}
          </h1>
          <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
            Manage your API keys, live token allowances, and model traffic at a glance.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onboardingDismissed && !allStepsDone && (
            <button
              type="button"
              onClick={reopenOnboarding}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium transition-colors hover:border-[var(--border-strong)]"
              style={{
                borderColor: 'var(--border-color)',
                background: 'var(--bg-surface)',
                color: 'var(--text-secondary)',
              }}
            >
              <CheckCircle2 className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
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
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition-all hover:border-[var(--border-strong)]"
            style={{
              borderColor: 'var(--border-color)',
              background: 'var(--bg-surface)',
              color: 'var(--text-primary)',
            }}
          >
            <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
            <span>{modelStats.total > 0 ? `${modelStats.total} Models Live` : 'Live Models'}</span>
            {modelStats.free > 0 && (
              <span
                className="px-1.5 py-0.5 rounded text-[10px] font-semibold"
                style={{ background: 'var(--success-subtle)', color: 'var(--success)' }}
              >
                {modelStats.free} Free
              </span>
            )}
          </button>

          <Link
            href="/chat"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-medium transition-colors hover:bg-[var(--surface-raised)]"
            style={{
              borderColor: 'var(--border-color)',
              background: 'var(--bg-surface)',
              color: 'var(--text-primary)',
            }}
          >
            <Zap className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
            AI Chat
          </Link>

          <Link
            href="/docs"
            className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-medium transition-colors hover:bg-[var(--surface-raised)]"
            style={{
              borderColor: 'var(--border-color)',
              background: 'var(--bg-surface)',
              color: 'var(--text-secondary)',
            }}
          >
            <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
            Docs
          </Link>

          <Link
            href="/dashboard/api-keys"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all hover:opacity-90"
            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            New API Key
          </Link>
        </div>
      </div>

      {/* Guided Onboarding Checklist (shown until dismissed or all 3 completed) */}
      {!onboardingDismissed && !allStepsDone && (
        <section
          aria-label="Getting started checklist"
          className="rounded-2xl border p-4 sm:p-5 relative overflow-hidden"
          style={{
            borderColor: 'var(--border-strong)',
            background: 'linear-gradient(135deg, var(--accent-subtle) 0%, var(--bg-surface) 70%)',
          }}
        >
          <div className="flex items-start justify-between gap-3 mb-3.5">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider font-mono" style={{ color: 'var(--accent)' }}>
                  Start Here
                </span>
                <span className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
                  {completedSteps}/3 completed
                </span>
              </div>
              <p className="text-xs sm:text-sm mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                Three quick steps to make your first request and expand your free token pool.
              </p>
            </div>
            <button
              type="button"
              onClick={dismissOnboarding}
              className="p-1.5 rounded-lg transition-colors hover:bg-[var(--surface-raised)]"
              style={{ color: 'var(--text-muted)' }}
              aria-label="Dismiss getting started guide"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <Link
              href="/dashboard/api-keys"
              className="flex items-start gap-3 rounded-xl border p-3.5 transition-colors hover:border-[var(--border-strong)]"
              style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
            >
              {stepHasKey ? (
                <CheckCircle2 className="w-4.5 h-4.5 shrink-0 mt-0.5" style={{ color: 'var(--success)' }} />
              ) : (
                <Circle className="w-4.5 h-4.5 shrink-0 mt-0.5" style={{ color: 'var(--accent)' }} />
              )}
              <div className="min-w-0">
                <p className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                  1. Create an API key
                </p>
                <p className="text-[11px] mt-0.5 leading-snug" style={{ color: 'var(--text-muted)' }}>
                  {stepHasKey ? `${keys.active} active key ready` : 'Generate your secret bearer token in 5 seconds'}
                </p>
              </div>
            </Link>

            <Link
              href="/chat"
              className="flex items-start gap-3 rounded-xl border p-3.5 transition-colors hover:border-[var(--border-strong)]"
              style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
            >
              {stepSentRequest ? (
                <CheckCircle2 className="w-4.5 h-4.5 shrink-0 mt-0.5" style={{ color: 'var(--success)' }} />
              ) : (
                <Circle className="w-4.5 h-4.5 shrink-0 mt-0.5" style={{ color: 'var(--accent)' }} />
              )}
              <div className="min-w-0">
                <p className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                  2. Send a test prompt
                </p>
                <p className="text-[11px] mt-0.5 leading-snug" style={{ color: 'var(--text-muted)' }}>
                  {stepSentRequest ? `${formatNumber(quota?.usedRequests ?? 0)} requests sent` : 'Try any free frontier model directly in AI Chat'}
                </p>
              </div>
            </Link>

            <Link
              href="/dashboard/rewards"
              className="flex items-start gap-3 rounded-xl border p-3.5 transition-colors hover:border-[var(--border-strong)]"
              style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
            >
              {stepHasBonus ? (
                <CheckCircle2 className="w-4.5 h-4.5 shrink-0 mt-0.5" style={{ color: 'var(--success)' }} />
              ) : (
                <Circle className="w-4.5 h-4.5 shrink-0 mt-0.5" style={{ color: 'var(--accent)' }} />
              )}
              <div className="min-w-0">
                <p className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                  3. Unlock +50M free tokens
                </p>
                <p className="text-[11px] mt-0.5 leading-snug" style={{ color: 'var(--text-muted)' }}>
                  {stepHasBonus ? `+${formatAllowance(bonusTokens)} bonus active` : 'Verify Telegram or share referrals for free reserve'}
                </p>
              </div>
            </Link>
          </div>
        </section>
      )}

      {/* 4 Top Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Available Quota Pool */}
        <div className="aether-card p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Tokens Remaining
            </span>
            <span
              className="w-8 h-8 rounded-xl flex items-center justify-center"
              style={{ background: 'var(--accent-subtle)', color: 'var(--accent)' }}
            >
              <TrendingUp className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <div className="my-3">
            <div className="font-display text-2xl sm:text-3xl font-semibold tabular-nums">
              {formatAllowance(remainingTokens)}
            </div>
            <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
              {monthlyTokens === null
                ? 'No monthly token cap on your plan'
                : `of ${formatAllowance(monthlyTokens)} total allowance`}
            </p>
          </div>
          <div className="flex items-center justify-between text-xs pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
            <span style={{ color: 'var(--text-muted)' }}>
              Today left: <strong style={{ color: 'var(--text-primary)' }}>{formatAllowance(dailyRemaining)}</strong>
            </span>
            <Link href="/dashboard/usage" className="font-medium" style={{ color: 'var(--accent)' }}>
              Details →
            </Link>
          </div>
        </div>

        {/* Card 2: Wallet Balance & Bonus Reserve */}
        <div className="aether-card p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Wallet &amp; Bonus Reserve
            </span>
            <span
              className="w-8 h-8 rounded-xl flex items-center justify-center"
              style={{ background: 'var(--accent-subtle)', color: 'var(--accent)' }}
            >
              <Wallet className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <div className="my-3">
            <div className="flex items-baseline gap-2">
              <span className="font-display text-2xl sm:text-3xl font-semibold tabular-nums">
                ${walletDollars}
              </span>
              {bonusTokens > 0 && (
                <span
                  className="text-xs font-mono font-semibold px-1.5 py-0.5 rounded"
                  style={{ background: 'var(--success-subtle)', color: 'var(--success)' }}
                >
                  +{formatAllowance(bonusTokens)}
                </span>
              )}
            </div>
            <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
              {walletCents > 0
                ? 'USD balance unlocks metered models'
                : bonusTokens > 0
                ? `+${formatAllowance(bonusTokens)} free bonus · Top up to unlock paid models`
                : 'Claim +50M via Telegram or top up $1+ for paid models'}
            </p>
          </div>
          <div className="flex items-center justify-between text-xs pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
            <Link href="/dashboard/rewards" className="font-semibold" style={{ color: 'var(--accent)' }}>
              +50M Rewards
            </Link>
            <Link href="/dashboard/wallet" className="font-medium" style={{ color: 'var(--text-secondary)' }}>
              Top up →
            </Link>
          </div>
        </div>

        {/* Card 3: Requests · 30 days */}
        <div className="aether-card p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Requests · 30 Days
            </span>
            <span
              className="w-8 h-8 rounded-xl flex items-center justify-center"
              style={{ background: 'var(--accent-subtle)', color: 'var(--accent)' }}
            >
              <Activity className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <div className="my-3">
            <div className="font-display text-2xl sm:text-3xl font-semibold tabular-nums">
              {formatNumber(quota?.usedRequests ?? 0)}
            </div>
            <p className="text-xs mt-1 tabular-nums" style={{ color: 'var(--text-muted)' }}>
              {formatNumber(usedTokens)} tokens spent this month
            </p>
          </div>
          <div className="flex items-center justify-between text-xs pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
            <span style={{ color: 'var(--text-muted)' }}>
              Avg {formatAllowance(avgDailyTokens)} / day
            </span>
            <Link href="/dashboard/usage" className="font-medium" style={{ color: 'var(--accent)' }}>
              View logs →
            </Link>
          </div>
        </div>

        {/* Card 4: Active API Keys */}
        <div className="aether-card p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              API Credentials
            </span>
            <span
              className="w-8 h-8 rounded-xl flex items-center justify-center"
              style={{ background: 'var(--accent-subtle)', color: 'var(--accent)' }}
            >
              <KeyRound className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <div className="my-3">
            <div className="font-display text-2xl sm:text-3xl font-semibold tabular-nums">
              {keys.active} {keys.active === 1 ? 'key' : 'keys'}
            </div>
            <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
              {keys.active > 0
                ? 'Active bearer keys authorized for v1/chat'
                : 'Create your first key to start calling the API'}
            </p>
          </div>
          <div className="flex items-center justify-between text-xs pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
            <span style={{ color: 'var(--text-muted)' }}>
              {keys.total} total created
            </span>
            <Link href="/dashboard/api-keys" className="font-semibold" style={{ color: 'var(--accent)' }}>
              Manage keys →
            </Link>
          </div>
        </div>
      </div>

      {/* 2-Column Main Split: Plain-English Allowance Breakdown + Rewards/Wallet Upgrade */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_1fr] gap-5">
        {/* Allowance Breakdown Card */}
        <div className="aether-card p-5 sm:p-6 flex flex-col justify-between space-y-5 min-w-0">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-semibold">How your allowances work</h2>
                <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  Each gateway call checks both your daily burst limit and overall token pool.
                </p>
              </div>
              <span
                className="text-[10px] font-mono uppercase tracking-wider px-2.5 py-0.5 rounded-md font-semibold border shrink-0"
                style={{
                  background: 'var(--accent-subtle)',
                  color: 'var(--accent)',
                  borderColor: 'var(--border-strong)',
                }}
              >
                {planName} Tier
              </span>
            </div>

            {/* Bar 1: Daily Burst Ceiling */}
            {dailyLimit !== null && dailyLimit !== undefined && (
              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-medium">Today&apos;s Daily Limit</span>
                  <span style={{ color: 'var(--text-muted)' }}>Resets 00:00 UTC</span>
                </div>
                <div
                  className="h-2.5 w-full rounded-full overflow-hidden"
                  style={{ background: 'var(--surface-raised)' }}
                >
                  <div
                    className="h-full rounded-full transition-all duration-500"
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
                    {formatNumber(dailyUsed)} used of {formatAllowance(dailyLimit)}
                  </span>
                  <span>{Math.round(dailyFraction * 100)}% used today</span>
                </div>
              </div>
            )}

            {/* Bar 2: Overall Sign-up / Monthly Token Pool */}
            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="font-medium">
                  {planSlug === 'free'
                    ? 'Free Sign-Up Grant + Bonus Reserve'
                    : 'Monthly Plan Allowance'}
                </span>
                <span style={{ color: 'var(--text-muted)' }}>
                  {monthlyTokens === null
                    ? 'No monthly cap'
                    : planSlug === 'free'
                    ? 'Never expires'
                    : 'Monthly cycle'}
                </span>
              </div>
              <div
                className="h-2.5 w-full rounded-full overflow-hidden"
                style={{ background: 'var(--surface-raised)' }}
              >
                <div
                  className="h-full rounded-full transition-all duration-500"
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
          </div>

          <div
            className="rounded-xl border p-3.5 text-xs space-y-2"
            style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-main)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 font-medium">
              <span style={{ color: 'var(--text-primary)' }}>Model Access</span>
              <span
                className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded"
                style={
                  paidModelsUnlocked
                    ? { background: 'var(--success-subtle)', color: 'var(--success)' }
                    : { background: 'var(--accent-subtle)', color: 'var(--accent)' }
                }
              >
                {paidModelsUnlocked ? 'Free + Metered Unlocked' : 'Free Models Active'}
              </span>
            </div>
            <div className="flex items-center justify-between font-medium pt-1.5 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
              <span style={{ color: 'var(--text-primary)' }}>Bonus Reserve vs USD Wallet</span>
              <span className="font-mono font-semibold tabular-nums" style={{ color: 'var(--accent)' }}>
                +{formatAllowance(bonusTokens)} · ${walletDollars}
              </span>
            </div>
            <p className="leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              <strong style={{ color: 'var(--text-secondary)' }}>Bonus tokens</strong> expand both your total reserve and daily ceiling on free models.{' '}
              <strong style={{ color: 'var(--text-secondary)' }}>USD Wallet funds</strong> unlock metered models and 30 RPM immediately on any plan.
            </p>
          </div>
        </div>

        {/* Unlock Rewards & Wallet Card */}
        <div
          className="rounded-2xl border p-5 sm:p-6 flex flex-col justify-between space-y-5"
          style={{
            borderColor: 'var(--border-strong)',
            background: 'linear-gradient(145deg, var(--accent-subtle), var(--bg-surface) 80%)',
          }}
        >
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              <span
                className="w-8 h-8 rounded-xl flex items-center justify-center"
                style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
              >
                <Gift className="w-4 h-4" aria-hidden="true" />
              </span>
              <h2 className="font-display text-base font-semibold">
                Expand Free Quota or Unlock All Models
              </h2>
            </div>

            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              Start free with ten million tokens, verify Telegram for +50M more, or fund your USD wallet to call every metered frontier model with zero markup.
            </p>

            <ul className="space-y-2 text-xs pt-1">
              <li className="flex items-center gap-2">
                <Check className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
                <span>+50,000,000 free tokens via Telegram verification</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
                <span>+5,000,000 bonus tokens for every developer you invite</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
                <span>Any USD wallet top-up unlocks metered models &amp; 30 RPM</span>
              </li>
            </ul>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            <Link
              href="/dashboard/rewards"
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold transition-opacity hover:opacity-90 whitespace-nowrap"
              style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
            >
              Claim +50M Free
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
            <Link
              href="/dashboard/wallet"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border text-xs font-semibold transition-colors hover:bg-[var(--surface-raised)] whitespace-nowrap"
              style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)', color: 'var(--text-primary)' }}
            >
              Open Wallet
            </Link>
          </div>
        </div>
      </div>

      {/* Live Daily Activity Chart Preview */}
      <section className="aether-card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="font-display text-base font-semibold">Recent traffic</h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              Daily tokens, requests, and errors across all your API keys and chat sessions.
            </p>
          </div>
          <Link href="/dashboard/usage" className="text-xs font-semibold" style={{ color: 'var(--accent)' }}>
            Open full Usage Explorer →
          </Link>
        </div>
        <DailyTokenChart points={daily} compact />
      </section>

      {/* Multi-Language Quickstart + Clickable Recent Requests */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.2fr] gap-5">
        <div className="aether-card p-5 sm:p-6 flex flex-col justify-between space-y-4 min-w-0">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                <h2 className="font-display text-sm font-semibold">Quickstart snippet</h2>
              </div>

              <div className="flex items-center gap-1.5">
                <div
                  className="inline-flex rounded-lg border p-0.5 text-[11px] font-mono"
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
                      className="px-2 py-1 rounded-md transition-colors"
                      style={{
                        background: quickLang === tab.id ? 'var(--accent-subtle)' : 'transparent',
                        color: quickLang === tab.id ? 'var(--accent)' : 'var(--text-muted)',
                        fontWeight: quickLang === tab.id ? 600 : 500,
                      }}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={copy}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium transition-colors"
                  style={{
                    borderColor: copied ? 'var(--success)' : 'var(--border-color)',
                    background: 'var(--bg-surface)',
                    color: copied ? 'var(--success)' : 'var(--text-secondary)',
                  }}
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>

            {keys.active === 0 ? (
              <div
                className="flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs"
                style={{
                  borderColor: 'var(--border-strong)',
                  background: 'var(--accent-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <span>You don&apos;t have an API key yet.</span>
                <Link href="/dashboard/api-keys" className="font-semibold shrink-0" style={{ color: 'var(--accent)' }}>
                  Create key →
                </Link>
              </div>
            ) : keys.primaryPrefix ? (
              <div
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs"
                style={{
                  borderColor: 'var(--border-subtle)',
                  background: 'var(--bg-main)',
                  color: 'var(--text-secondary)',
                }}
              >
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: 'var(--success)' }} />
                  <span className="truncate">
                    Active key: <strong style={{ color: 'var(--text-primary)' }}>{keys.primaryName || 'Default key'}</strong>
                  </span>
                  <code className="font-mono text-[11px] px-1.5 py-0.5 rounded" style={{ background: 'var(--bg-surface)', color: 'var(--accent)' }}>
                    {keys.primaryPrefix}…
                  </code>
                </span>
                <Link href="/dashboard/api-keys" className="font-semibold shrink-0" style={{ color: 'var(--accent)' }}>
                  Manage keys →
                </Link>
              </div>
            ) : null}

            <pre
              className="rounded-xl border p-3.5 text-[11.5px] font-mono overflow-x-auto leading-relaxed"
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
            className="flex flex-wrap items-center justify-between gap-2 text-xs pt-2 border-t"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
          >
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5" style={{ color: 'var(--success)' }} />
              Drop-in OpenAI SDK compatible
            </span>
            <Link href="/playground" className="font-semibold" style={{ color: 'var(--accent)' }}>
              Test in Playground →
            </Link>
          </div>
        </div>

        {/* Recent Requests */}
        <div className="aether-card p-5 sm:p-6 flex flex-col justify-between min-w-0">
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="font-display text-sm font-semibold">Recent requests</h2>
                <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  Click any entry to inspect latency, token split, or error details.
                </p>
              </div>
              <Link href="/dashboard/usage" className="text-xs font-semibold shrink-0" style={{ color: 'var(--accent)' }}>
                Full log →
              </Link>
            </div>

            {requests.length === 0 ? (
              <div
                className="rounded-xl border border-dashed py-10 px-4 text-center space-y-3"
                style={{ borderColor: 'var(--border-color)' }}
              >
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  No requests recorded yet. Send your first prompt in AI Chat or Playground to see live telemetry here.
                </p>
                <div className="flex items-center justify-center gap-2">
                  <Link
                    href="/chat"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold"
                    style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                  >
                    Open AI Chat
                  </Link>
                  <Link
                    href="/playground"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium"
                    style={{ borderColor: 'var(--border-color)', color: 'var(--text-secondary)' }}
                  >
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
                        <th className="text-left font-mono uppercase text-[10px] pb-2">Model</th>
                        <th className="text-left font-mono uppercase text-[10px] pb-2">Status</th>
                        <th className="text-right font-mono uppercase text-[10px] pb-2">Tokens</th>
                        <th className="text-right font-mono uppercase text-[10px] pb-2">Latency</th>
                        <th className="text-right font-mono uppercase text-[10px] pb-2">Time</th>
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
                          className="cursor-pointer transition-colors hover:bg-[var(--bg-main)]"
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
                          <td className="py-2.5 text-right whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>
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
                        <div className="flex items-center justify-between gap-2 text-[11px] mt-1.5 tabular-nums" style={{ color: 'var(--text-muted)' }}>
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
