'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, ChevronLeft, ChevronRight, Loader2, RefreshCw, Search } from 'lucide-react';
import { fetchUsage } from './api';
import {
  formatDay,
  formatLatency,
  formatNumber,
  formatPercent,
  formatPlanName,
  formatTimestamp,
} from './format';
import { DailyTokenChart } from './DailyTokenChart';
import { FailoverBadge, StatusBadge } from './StatusBadge';
import { useDashboardSession } from './DashboardSessionProvider';
import type { UsagePayload } from './types';

type StatusFilter = 'all' | 'SUCCESS' | 'FAILURE';

const PAGE_SIZE = 25;

const FILTERS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'SUCCESS', label: 'Success' },
  { value: 'FAILURE', label: 'Failure' },
];

/**
 * Usage: the month summary, the daily token chart, and the request log.
 */
export function UsageExplorer() {
  const session = useDashboardSession();
  const token = session.status === 'ready' ? session.token : null;

  const [data, setData] = useState<UsagePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [modelQuery, setModelQuery] = useState('');
  const [page, setPage] = useState(0);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const usage = await fetchUsage(token, 200);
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

  const filtered = useMemo(() => {
    if (!data) return [];
    const query = modelQuery.trim().toLowerCase();
    return data.requests.filter((request) => {
      if (statusFilter !== 'all' && request.status !== statusFilter) return false;
      if (!query) return true;
      return (
        request.modelSlug.toLowerCase().includes(query) ||
        request.upstreamModel.toLowerCase().includes(query) ||
        request.provider.toLowerCase().includes(query)
      );
    });
  }, [data, statusFilter, modelQuery]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const visible = filtered.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);

  const summary = useMemo(() => {
    if (!data) {
      return { errors: 0, averageLatency: 0, totalTokens: 0, totalRequests: 0 };
    }
    const errors = data.daily.reduce((sum, point) => sum + point.errors, 0);
    const latencies = data.requests.map((request) => request.latencyMs).filter((value) => value > 0);
    const averageLatency =
      latencies.length > 0 ? Math.round(latencies.reduce((sum, value) => sum + value, 0) / latencies.length) : 0;
    return {
      errors,
      averageLatency,
      totalTokens: data.quota.usedTokens,
      totalRequests: data.quota.usedRequests,
    };
  }, [data]);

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

  const tokenRatio = data.quota.monthlyTokens > 0 ? data.quota.usedTokens / data.quota.monthlyTokens : 0;

  const cards = [
    { label: 'Tokens used', value: formatNumber(summary.totalTokens), hint: 'this month' },
    { label: 'Requests', value: formatNumber(summary.totalRequests), hint: 'this month' },
    { label: 'Errors', value: formatNumber(summary.errors), hint: 'last 30 days' },
    { label: 'Average latency', value: formatLatency(summary.averageLatency), hint: `last ${data.requests.length} requests` },
  ];

  return (
    <div className="space-y-6">
      {/* ------------------------------------------------------------ summary */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3" aria-label="Usage summary">
        {cards.map((card) => (
          <div
            key={card.label}
            className="aether-card px-4 py-4"
            style={{ background: 'var(--bg-surface)' }}
          >
            <p className="text-[10px] font-mono uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              {card.label}
            </p>
            <p className="font-display text-2xl font-semibold tabular-nums mt-1.5">{card.value}</p>
            <p className="text-[11px] mt-1" style={{ color: 'var(--text-muted)' }}>
              {card.hint}
            </p>
          </div>
        ))}
      </section>

      {/* -------------------------------------------------------------- chart */}
      <section
        className="aether-card p-5 sm:p-6"
        style={{ background: 'var(--bg-surface)' }}
        aria-labelledby="daily-chart-heading"
      >
        <div className="flex items-center justify-between gap-3 mb-4">
          <h2 id="daily-chart-heading" className="font-display text-[15px] font-semibold">
            Tokens per day
          </h2>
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

        <DailyTokenChart points={data.daily} />
      </section>

      {/* -------------------------------------------------------- request log */}
      <section
        className="aether-card p-5 sm:p-6"
        style={{ background: 'var(--bg-surface)' }}
        aria-labelledby="request-log-heading"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 id="request-log-heading" className="font-display text-[15px] font-semibold">
              Request log
            </h2>
            <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
              {formatNumber(filtered.length)} of {formatNumber(data.requests.length)} recent requests
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex items-center rounded-lg border p-0.5"
              style={{ borderColor: 'var(--border-color)', background: 'var(--bg-elevated)' }}
              role="group"
              aria-label="Filter by status"
            >
              {FILTERS.map((filter) => {
                const active = statusFilter === filter.value;
                return (
                  <button
                    key={filter.value}
                    type="button"
                    onClick={() => {
                      setStatusFilter(filter.value);
                      setPage(0);
                    }}
                    aria-pressed={active}
                    className="px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors"
                    style={{
                      background: active ? 'var(--accent-subtle)' : 'transparent',
                      color: active ? 'var(--accent)' : 'var(--text-secondary)',
                    }}
                  >
                    {filter.label}
                  </button>
                );
              })}
            </div>

            <div
              className="inline-flex items-center gap-2 rounded-lg border px-2.5 py-1.5"
              style={{ borderColor: 'var(--border-color)', background: 'var(--bg-elevated)' }}
            >
              <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
              <label htmlFor="model-search" className="sr-only">
                Search by model
              </label>
              <input
                id="model-search"
                type="search"
                value={modelQuery}
                onChange={(event) => {
                  setModelQuery(event.target.value);
                  setPage(0);
                }}
                placeholder="Search model"
                className="w-32 sm:w-44 text-xs outline-none bg-transparent"
                style={{ color: 'var(--text-primary)' }}
              />
            </div>
          </div>
        </div>

        {data.requests.length === 0 ? (
          <p className="text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            No requests yet. Create an API key and point your app at the gateway to see requests here.
          </p>
        ) : visible.length === 0 ? (
          <p className="text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            No requests match this filter.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm">
              <thead>
                <tr style={{ color: 'var(--text-muted)' }}>
                  <th className="text-left text-[10px] font-mono uppercase tracking-wider pb-3">Time</th>
                  <th className="text-left text-[10px] font-mono uppercase tracking-wider pb-3">Model</th>
                  <th className="text-left text-[10px] font-mono uppercase tracking-wider pb-3">Provider</th>
                  <th className="text-left text-[10px] font-mono uppercase tracking-wider pb-3">Status</th>
                  <th className="text-right text-[10px] font-mono uppercase tracking-wider pb-3">Latency</th>
                  <th className="text-right text-[10px] font-mono uppercase tracking-wider pb-3">Input</th>
                  <th className="text-right text-[10px] font-mono uppercase tracking-wider pb-3">Output</th>
                  <th className="text-right text-[10px] font-mono uppercase tracking-wider pb-3">Total</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((request) => (
                  <tr key={request.id} style={{ borderTop: '1px solid var(--border-subtle)' }}>
                    <td className="py-2.5 pr-4 text-xs whitespace-nowrap" style={{ color: 'var(--text-secondary)' }}>
                      {formatTimestamp(request.createdAt)}
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-xs" title={request.upstreamModel}>
                      {request.modelSlug}
                    </td>
                    <td className="py-2.5 pr-4 text-xs" style={{ color: 'var(--text-secondary)' }}>
                      {request.provider}
                    </td>
                    <td className="py-2.5 pr-4">
                      <span className="inline-flex items-center gap-1.5">
                        <StatusBadge status={request.status} />
                        {request.fallbackTriggered && <FailoverBadge />}
                      </span>
                    </td>
                    <td className="py-2.5 pr-4 text-right text-xs tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                      {formatLatency(request.latencyMs)}
                    </td>
                    <td className="py-2.5 pr-4 text-right text-xs tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                      {formatNumber(request.inputTokens)}
                    </td>
                    <td className="py-2.5 pr-4 text-right text-xs tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                      {formatNumber(request.outputTokens)}
                    </td>
                    <td className="py-2.5 text-right text-xs tabular-nums font-medium">
                      {formatNumber(request.totalTokens)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {filtered.length > PAGE_SIZE && (
          <div className="flex items-center justify-between gap-3 mt-4 pt-4" style={{ borderTop: '1px solid var(--border-subtle)' }}>
            <span className="text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
              Page {safePage + 1} of {pageCount}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPage((current) => Math.max(0, current - 1))}
                disabled={safePage === 0}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium disabled:opacity-40"
                style={{ borderColor: 'var(--border-color)', color: 'var(--text-secondary)' }}
              >
                <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                Previous
              </button>
              <button
                type="button"
                onClick={() => setPage((current) => Math.min(pageCount - 1, current + 1))}
                disabled={safePage >= pageCount - 1}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium disabled:opacity-40"
                style={{ borderColor: 'var(--border-color)', color: 'var(--text-secondary)' }}
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </section>

      {/* ----------------------------------------------------------- allowance */}
      <section
        className="aether-card p-5 sm:p-6"
        style={{ background: 'var(--bg-surface)' }}
        aria-labelledby="allowance-heading"
      >
        <h2 id="allowance-heading" className="font-display text-[15px] font-semibold mb-3">
          Current allowance
        </h2>
        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
          <div>
            <dt className="text-[10px] font-mono uppercase tracking-wider mb-1" style={{ color: 'var(--text-muted)' }}>
              Tokens used
            </dt>
            <dd className="tabular-nums">{formatNumber(data.quota.usedTokens)}</dd>
          </div>
          <div>
            <dt className="text-[10px] font-mono uppercase tracking-wider mb-1" style={{ color: 'var(--text-muted)' }}>
              Tokens left
            </dt>
            <dd className="tabular-nums">{formatNumber(data.quota.remainingTokens)}</dd>
          </div>
          <div>
            <dt className="text-[10px] font-mono uppercase tracking-wider mb-1" style={{ color: 'var(--text-muted)' }}>
              Requests left
            </dt>
            <dd className="tabular-nums">{formatNumber(data.quota.remainingRequests)}</dd>
          </div>
          <div>
            <dt className="text-[10px] font-mono uppercase tracking-wider mb-1" style={{ color: 'var(--text-muted)' }}>
              Period
            </dt>
            <dd>
              {formatDay(data.quota.periodStart)} to {formatDay(data.quota.periodEnd)}
            </dd>
          </div>
        </dl>
        <div
          className="h-2.5 w-full rounded-full overflow-hidden mt-4"
          style={{ background: 'var(--border-subtle)' }}
          role="progressbar"
          aria-valuenow={Math.round(tokenRatio * 100)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Monthly token allowance used"
        >
          <div
            className={`h-full rounded-full ${
              tokenRatio >= 1 ? 'bg-rose-500' : tokenRatio >= 0.85 ? 'bg-amber-500' : 'bg-[var(--accent)]'
            }`}
            style={{ width: `${Math.min(100, Math.max(0, tokenRatio * 100))}%` }}
          />
        </div>
        <p className="text-xs mt-2" style={{ color: 'var(--text-secondary)' }}>
          {formatPercent(tokenRatio)} of the {formatNumber(data.quota.monthlyTokens)} tokens on the{' '}
          {formatPlanName(data.quota.planSlug)} plan.
        </p>
      </section>
    </div>
  );
}
