import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { GatewayShell } from '@/components/site/GatewayShell';
import { VendorMark } from '@/components/gateway/VendorMark';
import { getModelRankings } from '@/lib/gateway/rankings';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Model Rankings · Live Traffic Leaderboard',
  description:
    'Most used AI models on the Aether gateway ranked by 30-day token throughput, request volume, and live latency.',
};

function formatCompact(value: number): string {
  if (value === 0) return '0';
  return new Intl.NumberFormat('en-US', {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value);
}

function formatLatency(ms: number): string {
  if (ms <= 0) return '—';
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

export default async function RankingsPage() {
  const rankings = await getModelRankings(50);

  const totalTokens30d = rankings.reduce((sum, item) => sum + item.totalTokens, 0);
  const totalRequests30d = rankings.reduce((sum, item) => sum + item.requestCount, 0);
  const maxTokens = rankings.reduce((max, item) => Math.max(max, item.totalTokens), 0);
  const activeModels = rankings.filter((r) => r.requestCount > 0);
  const avgLatency =
    activeModels.length > 0
      ? Math.round(activeModels.reduce((sum, r) => sum + r.avgLatencyMs, 0) / activeModels.length)
      : 0;

  const podium = rankings.slice(0, 3);

  const metrics = [
    { label: '30d token volume', value: formatCompact(totalTokens30d), note: 'Total metered tokens' },
    { label: '30d API calls', value: formatCompact(totalRequests30d), note: 'Completed requests' },
    { label: 'Ranked models', value: String(rankings.length), note: 'Published slugs' },
    { label: 'Median speed', value: formatLatency(avgLatency), note: 'Across active models' },
  ];

  return (
    <GatewayShell width="wide">
      <div className="pt-12 sm:pt-16 pb-24 sm:pb-32">
        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
          <div>
            <p className="text-xs font-mono mb-3" style={{ color: 'var(--accent)' }}>
              Live telemetry · 30-day window
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-medium tracking-[-0.02em] leading-[1.08]">
              Model rankings
            </h1>
            <p
              className="text-[15px] mt-3 max-w-[60ch] leading-relaxed"
              style={{ color: 'var(--text-secondary)' }}
            >
              Real production traffic across the Aether gateway ranked by monthly
              token throughput, request volume, and response speed.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Link href="/chat" className="btn btn-sm">
              Open chat
            </Link>
            <Link href="/models" className="btn btn-primary btn-sm">
              Explore full catalogue
              <ArrowRight className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
            </Link>
          </div>
        </div>

        {/* 4 Pure Numeric Telemetry Tiles */}
        <dl className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-10">
          {metrics.map((m) => (
            <div key={m.label} className="aether-card p-5">
              <dt className="text-xs font-mono mb-2" style={{ color: 'var(--text-muted)' }}>
                {m.label}
              </dt>
              <dd className="font-display text-2xl sm:text-3xl font-medium tabular-nums">
                {m.value}
              </dd>
              <dd className="text-xs mt-1.5" style={{ color: 'var(--text-muted)' }}>
                {m.note}
              </dd>
            </div>
          ))}
        </dl>

        {/* Top 3 Models */}
        {podium.length > 0 && (
          <div className="mb-10">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
                Top performing models
              </h2>
              <span className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
                Updated from gateway telemetry
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {podium.map((item, idx) => {
                const share =
                  totalTokens30d > 0
                    ? Math.max(1, Math.round((item.totalTokens / totalTokens30d) * 100))
                    : 0;
                const rankLabel = idx === 0 ? '#1 Leader' : idx === 1 ? '#2 Runner-up' : '#3 Third';

                return (
                  <div
                    key={item.slug}
                    className="aether-card p-5 flex flex-col justify-between"
                    style={{
                      borderColor:
                        idx === 0
                          ? 'color-mix(in srgb, var(--accent) 42%, var(--border-color))'
                          : 'var(--border-color)',
                    }}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-4 text-xs font-mono">
                        <span style={{ color: idx === 0 ? 'var(--accent)' : 'var(--text-muted)' }}>
                          {rankLabel}
                        </span>
                        {item.isFree && (
                          <span style={{ color: 'var(--success)' }}>Free tier</span>
                        )}
                      </div>

                      <div className="flex items-start gap-3">
                        <VendorMark vendor={item.vendor} size={36} />
                        <div className="min-w-0 flex-1">
                          <Link
                            href={`/models/${item.slug}`}
                            className="font-display text-lg font-medium hover:underline block truncate"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {item.displayName}
                          </Link>
                          <p className="font-mono text-xs truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                            {item.vendor} · {item.slug}
                          </p>
                        </div>
                      </div>

                      <div
                        className="grid grid-cols-3 gap-2 mt-5 pt-4"
                        style={{ borderTop: '1px solid var(--border-subtle)' }}
                      >
                        <div>
                          <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                            Tokens
                          </div>
                          <div className="font-mono text-sm font-medium tabular-nums mt-0.5">
                            {formatCompact(item.totalTokens)}
                          </div>
                        </div>
                        <div>
                          <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                            Calls
                          </div>
                          <div className="font-mono text-sm font-medium tabular-nums mt-0.5">
                            {formatCompact(item.requestCount)}
                          </div>
                        </div>
                        <div>
                          <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                            Latency
                          </div>
                          <div className="font-mono text-sm font-medium tabular-nums mt-0.5">
                            {formatLatency(item.avgLatencyMs)}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div
                      className="mt-5 pt-3.5 flex items-center justify-between gap-2"
                      style={{ borderTop: '1px solid var(--border-subtle)' }}
                    >
                      <span className="text-xs font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                        {totalTokens30d > 0 ? `${share}% of gateway volume` : 'Ready for traffic'}
                      </span>
                      <Link
                        href={`/chat?model=${item.slug}`}
                        className={idx === 0 ? 'btn btn-primary btn-sm' : 'btn btn-sm'}
                      >
                        Open chat
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Full Leaderboard Table */}
        <div className="aether-card overflow-hidden">
          <div
            className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            style={{ borderBottom: '1px solid var(--border-color)' }}
          >
            <div>
              <h2 className="font-display text-base font-medium">Complete gateway leaderboard</h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                Inspect capabilities, context limits, and live endpoint snippets per model
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
              Top {rankings.length} models
            </span>
          </div>

          {rankings.length === 0 ? (
            <div className="px-6 py-12 text-center space-y-3">
              <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                No traffic telemetry recorded for the 30-day window yet
              </p>
              <p className="text-xs max-w-md mx-auto leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                Rankings update automatically as requests flow through the gateway. Browse available models or check live system health below.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <Link href="/models" className="btn btn-primary btn-sm">
                  Browse models
                </Link>
                <Link href="/status" className="btn btn-sm">
                  Check status
                </Link>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-color)', background: 'var(--surface-raised)' }}>
                    <th className="px-4 py-3 font-mono text-xs font-medium text-center w-14" style={{ color: 'var(--text-muted)' }}>
                      Rank
                    </th>
                    <th className="px-4 py-3 font-mono text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                      Model
                    </th>
                    <th className="px-4 py-3 font-mono text-xs font-medium hidden md:table-cell" style={{ color: 'var(--text-muted)' }}>
                      Tier
                    </th>
                    <th className="px-4 py-3 font-mono text-xs font-medium hidden lg:table-cell w-48" style={{ color: 'var(--text-muted)' }}>
                      Throughput share
                    </th>
                    <th className="px-4 py-3 font-mono text-xs font-medium text-right" style={{ color: 'var(--text-muted)' }}>
                      Tokens (30d)
                    </th>
                    <th className="px-4 py-3 font-mono text-xs font-medium text-right hidden sm:table-cell" style={{ color: 'var(--text-muted)' }}>
                      Calls
                    </th>
                    <th className="px-4 py-3 font-mono text-xs font-medium text-right hidden xl:table-cell" style={{ color: 'var(--text-muted)' }}>
                      Latency
                    </th>
                    <th className="px-4 py-3 font-mono text-xs font-medium text-right" style={{ color: 'var(--text-muted)' }}>
                      Launch
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rankings.map((item) => {
                    const barPct =
                      maxTokens > 0 ? Math.max(4, Math.round((item.totalTokens / maxTokens) * 100)) : 6;

                    return (
                      <tr
                        key={item.slug}
                        className="transition-colors duration-150 hover:bg-[var(--surface-raised)]"
                        style={{ borderTop: '1px solid var(--border-subtle)' }}
                      >
                        <td className="px-4 py-3.5 text-center font-mono text-xs font-medium tabular-nums">
                          <span
                            style={{
                              color: item.rank <= 3 ? 'var(--accent)' : 'var(--text-muted)',
                            }}
                          >
                            {item.rank}
                          </span>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-3">
                            <VendorMark vendor={item.vendor} size={26} />
                            <div className="min-w-0">
                              <Link
                                href={`/models/${item.slug}`}
                                className="font-medium hover:underline flex items-center gap-2 truncate"
                                style={{ color: 'var(--text-primary)' }}
                              >
                                <span className="truncate">{item.displayName}</span>
                                {item.isFree ? (
                                  <span
                                    className="text-xs font-mono shrink-0"
                                    style={{ color: 'var(--success)' }}
                                  >
                                    Free
                                  </span>
                                ) : null}
                              </Link>
                              <div className="font-mono text-xs truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                                {item.vendor} · {item.slug}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 hidden md:table-cell">
                          <span
                            className="font-mono text-xs"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            {item.tier}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 hidden lg:table-cell">
                          <div className="w-full h-1.5 rounded-sm overflow-hidden" style={{ background: 'var(--border-subtle)' }}>
                            <div
                              className="h-full rounded-sm"
                              style={{
                                width: `${barPct}%`,
                                background: 'var(--accent)',
                              }}
                            />
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-xs font-medium tabular-nums">
                          {formatCompact(item.totalTokens)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums hidden sm:table-cell" style={{ color: 'var(--text-secondary)' }}>
                          {formatCompact(item.requestCount)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums hidden xl:table-cell" style={{ color: 'var(--text-muted)' }}>
                          {formatLatency(item.avgLatencyMs)}
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <Link href={`/chat?model=${item.slug}`} className="btn btn-sm">
                              Chat
                            </Link>
                            <Link
                              href={`/playground?model=${item.slug}`}
                              className="text-xs font-medium hidden sm:inline-flex transition-colors duration-150 hover:text-[var(--text-primary)]"
                              style={{ color: 'var(--accent)' }}
                            >
                              Playground
                            </Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </GatewayShell>
  );
}
