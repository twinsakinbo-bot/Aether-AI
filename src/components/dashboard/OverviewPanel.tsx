'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, ArrowRight, Loader2, RefreshCw } from 'lucide-react';
import { fetchUsage } from './api';
import { formatCompact, formatDay, formatLatency, formatNumber, formatPercent, formatPlanName, formatRelativeTime, formatTimestamp } from './format';
import { StatusBadge, FailoverBadge } from './StatusBadge';
import { useDashboardSession } from './DashboardSessionProvider';
import type { UsagePayload } from './types';

/**
 * The overview: how much of the monthly allowance is left, and what the last
 * few requests did.
 */
export function OverviewPanel() {
  const session = useDashboardSession();
  const token = session.status === 'ready' ? session.token : null;
  const [data, setData] = useState<UsagePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const usage = await fetchUsage(token, 5);
      setData(usage);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Your usage could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center gap-2 py-20 text-sm" style={{ color: 'var(--text-muted)' }}>
        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
        Loading your usage
      </div>
    );
  }

  if (error && !data) {
    return (
      <div
        className="flex items-start gap-2 rounded-xl border border-rose-500/30 dark:border-rose-400/30 bg-rose-500/10 dark:bg-rose-400/10 px-4 py-4 text-sm"
        style={{ color: 'var(--text-primary)' }}
        role="alert"
      >
        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" aria-hidden="true" />
        <div>
          <p>{error}</p>
          <button
            type="button"
            onClick={() => void load()}
            className="mt-2 text-xs font-medium underline underline-offset-2"
            style={{ color: 'var(--accent)' }}
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  if (!data) return null;

  const { quota, requests } = data;
  const tokenRatio = quota.monthlyTokens > 0 ? quota.usedTokens / quota.monthlyTokens : 0;
  const requestRatio = quota.monthlyRequests > 0 ? quota.usedRequests / quota.monthlyRequests : 0;

  const barColor =
    tokenRatio >= 1
      ? 'bg-rose-500'
      : tokenRatio >= 0.85
        ? 'bg-amber-500'
        : 'bg-[var(--accent)]';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      {/* ------------------------------------------------------ quota card */}
      <section
        className="aether-card p-5 sm:p-6 lg:col-span-2"
        style={{ background: 'var(--bg-surface)' }}
        aria-labelledby="quota-heading"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="quota-heading" className="text-[11px] font-mono uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              Tokens remaining
            </h2>
            <p className="font-display text-4xl sm:text-5xl font-semibold tabular-nums mt-2 leading-none">
              {formatNumber(quota.remainingTokens)}
            </p>
            <p className="text-xs mt-2" style={{ color: 'var(--text-secondary)' }}>
              of {formatNumber(quota.monthlyTokens)} tokens on the {formatPlanName(quota.planSlug)} plan
            </p>
          </div>

          <div className="flex flex-col items-end gap-2 shrink-0">
            <span
              className="px-2.5 py-1 rounded-lg text-[11px] font-mono border"
              style={{ borderColor: 'var(--border-color)', color: 'var(--text-secondary)' }}
            >
              {formatPlanName(quota.planSlug)}
            </span>
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex items-center gap-1.5 text-[11px] font-medium transition-colors hover:opacity-70"
              style={{ color: 'var(--text-muted)' }}
              aria-label="Refresh usage"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              Refresh
            </button>
          </div>
        </div>

        <div className="mt-6">
          <div
            className="h-2.5 w-full rounded-full overflow-hidden"
            style={{ background: 'var(--border-subtle)' }}
            role="progressbar"
            aria-valuenow={Math.round(tokenRatio * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Monthly token allowance used"
          >
            <div
              className={`h-full rounded-full transition-all duration-500 ${barColor}`}
              style={{ width: `${Math.min(100, Math.max(0, tokenRatio * 100))}%` }}
            />
          </div>
          <div className="flex items-center justify-between mt-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
            <span className="tabular-nums">
              {formatNumber(quota.usedTokens)} used ({formatPercent(tokenRatio)})
            </span>
            {tokenRatio >= 0.85 && (
              <span className="text-amber-600 dark:text-amber-400 font-medium">
                {tokenRatio >= 1 ? 'Allowance used up' : 'Approaching the limit'}
              </span>
            )}
          </div>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-6 pt-5" style={{ borderTop: '1px solid var(--border-subtle)' }}>
          <div>
            <dt className="text-[10px] font-mono uppercase tracking-wider mb-1" style={{ color: 'var(--text-muted)' }}>
              Requests
            </dt>
            <dd className="text-sm tabular-nums">
              {formatNumber(quota.usedRequests)}{' '}
              <span style={{ color: 'var(--text-muted)' }}>of {formatNumber(quota.monthlyRequests)}</span>
            </dd>
            <div
              className="h-1.5 w-full rounded-full overflow-hidden mt-2"
              style={{ background: 'var(--border-subtle)' }}
            >
              <div
                className={`h-full rounded-full ${requestRatio >= 1 ? 'bg-rose-500' : requestRatio >= 0.85 ? 'bg-amber-500' : 'bg-[var(--accent)]'}`}
                style={{ width: `${Math.min(100, Math.max(0, requestRatio * 100))}%` }}
              />
            </div>
          </div>

          <div>
            <dt className="text-[10px] font-mono uppercase tracking-wider mb-1" style={{ color: 'var(--text-muted)' }}>
              Period
            </dt>
            <dd className="text-sm">
              {formatDay(quota.periodStart)} to {formatDay(quota.periodEnd)}
            </dd>
          </div>

          <div>
            <dt className="text-[10px] font-mono uppercase tracking-wider mb-1" style={{ color: 'var(--text-muted)' }}>
              Requests left
            </dt>
            <dd className="text-sm tabular-nums">{formatNumber(quota.remainingRequests)}</dd>
          </div>
        </dl>
      </section>

      {/* ----------------------------------------------------- recent calls */}
      <section
        className="aether-card p-5 sm:p-6 flex flex-col"
        style={{ background: 'var(--bg-surface)' }}
        aria-labelledby="recent-heading"
      >
        <div className="flex items-center justify-between gap-3 mb-4">
          <h2 id="recent-heading" className="font-display text-[15px] font-semibold">
            Recent requests
          </h2>
          <Link
            href="/dashboard/usage"
            className="inline-flex items-center gap-1 text-xs font-medium transition-colors hover:opacity-70"
            style={{ color: 'var(--accent)' }}
          >
            View all
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        </div>

        {requests.length === 0 ? (
          <p className="text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            No requests yet. Create an API key and point your app at the gateway to see it here.
          </p>
        ) : (
          <ul className="flex-1 space-y-3">
            {requests.map((request) => (
              <li key={request.id} className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-mono truncate" style={{ color: 'var(--text-primary)' }}>
                    {request.modelSlug}
                  </span>
                  <StatusBadge status={request.status} />
                </div>
                <div className="flex items-center gap-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  <span className="truncate">{request.provider}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{formatCompact(request.totalTokens)} tokens</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{formatLatency(request.latencyMs)}</span>
                  {request.fallbackTriggered && <FailoverBadge />}
                </div>
                <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {formatTimestamp(request.createdAt)} ({formatRelativeTime(request.createdAt)})
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
