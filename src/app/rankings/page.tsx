import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Trophy, Flame, Zap, Activity, MessageSquare, Sparkles } from 'lucide-react';
import { GatewayShell } from '@/components/site/GatewayShell';
import { VendorMark } from '@/components/gateway/VendorMark';
import { getModelRankings } from '@/lib/gateway/rankings';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Model Rankings · Live Traffic Leaderboard',
  description: 'Most used AI models on the Aether gateway ranked by 30-day token throughput, request volume, and live latency.',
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

  return (
    <GatewayShell width="wide">
      <div className="pt-12 sm:pt-20 pb-24 sm:pb-32">
        {/* Cinematic Hero Banner */}
        <div
          className="relative rounded-3xl border p-6 sm:p-10 mb-10 overflow-hidden"
          style={{
            borderColor: 'color-mix(in srgb, var(--accent) 28%, var(--border-color))',
            background:
              'radial-gradient(900px circle at 12% 0%, var(--accent-subtle), transparent 65%), var(--bg-surface)',
          }}
        >
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div>
              <div
                className="inline-flex items-center gap-2 px-3 py-1 rounded-full border text-[11px] font-mono uppercase tracking-wider mb-4"
                style={{
                  borderColor: 'color-mix(in srgb, var(--accent) 35%, var(--border-color))',
                  background: 'var(--accent-subtle)',
                  color: 'var(--accent)',
                }}
              >
                <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
                Live Telemetry Leaderboard · 30-Day Window
              </div>
              <h1 className="font-display text-[2rem] sm:text-[2.75rem] font-semibold tracking-tight leading-[1.06]">
                Model Rankings
              </h1>
              <p
                className="text-[14px] sm:text-[15.5px] mt-2.5 max-w-[62ch] leading-relaxed"
                style={{ color: 'var(--text-secondary)' }}
              >
                Real production traffic across the Aether gateway, ranked by monthly token throughput, request volume, and median response speed.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                href="/chat"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border text-xs font-semibold transition-colors hover:bg-[var(--accent-subtle)]"
                style={{ borderColor: 'var(--border-color)', color: 'var(--text-primary)' }}
              >
                <MessageSquare className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                Launch AI Chat
              </Link>
              <Link
                href="/models"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold transition-opacity hover:opacity-90"
                style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
              >
                Explore Full Catalog
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>

          {/* 4 Summary Strip Metrics */}
          <div
            className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-8 pt-6"
            style={{ borderTop: '1px solid var(--border-subtle)' }}
          >
            <div className="rounded-2xl border px-4 py-3.5" style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-main)' }}>
              <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                <span>30d Token Volume</span>
                <Flame className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              </div>
              <p className="font-display text-xl sm:text-2xl font-semibold tabular-nums mt-1">
                {formatCompact(totalTokens30d)}
              </p>
            </div>

            <div className="rounded-2xl border px-4 py-3.5" style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-main)' }}>
              <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                <span>30d API Calls</span>
                <Activity className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              </div>
              <p className="font-display text-xl sm:text-2xl font-semibold tabular-nums mt-1">
                {formatCompact(totalRequests30d)}
              </p>
            </div>

            <div className="rounded-2xl border px-4 py-3.5" style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-main)' }}>
              <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                <span>Ranked Models</span>
                <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              </div>
              <p className="font-display text-xl sm:text-2xl font-semibold tabular-nums mt-1">
                {rankings.length}
              </p>
            </div>

            <div className="rounded-2xl border px-4 py-3.5" style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-main)' }}>
              <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                <span>Avg Response Speed</span>
                <Zap className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              </div>
              <p className="font-display text-xl sm:text-2xl font-semibold tabular-nums mt-1">
                {formatLatency(avgLatency)}
              </p>
            </div>
          </div>
        </div>

        {/* Top 3 Podium Cards */}
        {podium.length > 0 && (
          <div className="mb-10">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xs font-mono uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                Top Performing Models
              </h2>
              <span className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
                Updated live from gateway telemetry
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {podium.map((item, idx) => {
                const share =
                  totalTokens30d > 0
                    ? Math.max(1, Math.round((item.totalTokens / totalTokens30d) * 100))
                    : 0;
                const badgeStyles =
                  idx === 0
                    ? { label: '#1 · GOLD LEADER', color: 'var(--warning)', bg: 'var(--warning-subtle)', border: 'color-mix(in srgb, var(--warning) 35%, var(--border-color))' }
                    : idx === 1
                      ? { label: '#2 · RUNNER UP', color: 'var(--accent)', bg: 'var(--accent-subtle)', border: 'color-mix(in srgb, var(--accent) 35%, var(--border-color))' }
                      : { label: '#3 · TOP CONTENDER', color: 'var(--success)', bg: 'var(--success-subtle)', border: 'color-mix(in srgb, var(--success) 35%, var(--border-color))' };

                return (
                  <div
                    key={item.slug}
                    className="rounded-2xl border p-5 flex flex-col justify-between transition-transform hover:-translate-y-0.5"
                    style={{
                      borderColor: idx === 0 ? badgeStyles.border : 'var(--border-color)',
                      background:
                        idx === 0
                          ? 'radial-gradient(500px circle at 100% 0%, rgba(245, 158, 11, 0.08), transparent 70%), var(--bg-surface)'
                          : 'var(--bg-surface)',
                    }}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-4">
                        <span
                          className="text-[10px] font-mono font-semibold uppercase tracking-wider px-2.5 py-1 rounded-full border"
                          style={{
                            color: badgeStyles.color,
                            background: badgeStyles.bg,
                            borderColor: badgeStyles.border,
                          }}
                        >
                          {badgeStyles.label}
                        </span>
                        {item.isFree && (
                          <span
                            className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-md"
                            style={{ background: 'var(--accent-subtle)', color: 'var(--accent)' }}
                          >
                            Free Tier
                          </span>
                        )}
                      </div>

                      <div className="flex items-start gap-3.5">
                        <VendorMark vendor={item.vendor} size={36} />
                        <div className="min-w-0 flex-1">
                          <Link
                            href={`/models/${item.slug}`}
                            className="font-display text-lg font-semibold hover:underline block truncate"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {item.displayName}
                          </Link>
                          <p className="font-mono text-[11px] truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                            {item.vendor} · {item.slug}
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 mt-5 pt-4" style={{ borderTop: '1px solid var(--border-subtle)' }}>
                        <div>
                          <div className="text-[10px] font-mono uppercase" style={{ color: 'var(--text-muted)' }}>
                            Tokens
                          </div>
                          <div className="font-mono text-sm font-semibold tabular-nums mt-0.5">
                            {formatCompact(item.totalTokens)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] font-mono uppercase" style={{ color: 'var(--text-muted)' }}>
                            Calls
                          </div>
                          <div className="font-mono text-sm font-semibold tabular-nums mt-0.5">
                            {formatCompact(item.requestCount)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] font-mono uppercase" style={{ color: 'var(--text-muted)' }}>
                            Latency
                          </div>
                          <div className="font-mono text-sm font-semibold tabular-nums mt-0.5">
                            {formatLatency(item.avgLatencyMs)}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="mt-5 pt-3.5 flex items-center justify-between gap-2" style={{ borderTop: '1px solid var(--border-subtle)' }}>
                      <span className="text-[11px] font-mono" style={{ color: 'var(--text-muted)' }}>
                        {totalTokens30d > 0 ? `${share}% of gateway volume` : 'Ready for traffic'}
                      </span>
                      <div className="flex items-center gap-2">
                        <Link
                          href={`/chat?model=${item.slug}`}
                          className="text-xs font-medium px-3 py-1.5 rounded-lg transition-opacity hover:opacity-90"
                          style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                        >
                          Chat →
                        </Link>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Full Leaderboard Table */}
        <div
          className="rounded-2xl border overflow-hidden"
          style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
        >
          <div
            className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            style={{ borderBottom: '1px solid var(--border-color)' }}
          >
            <div>
              <h2 className="font-display text-base font-semibold">Complete Gateway Leaderboard</h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                Click any model to inspect capabilities, context limits, and live endpoint snippets.
              </p>
            </div>
            <span className="text-[11px] font-mono uppercase tracking-wider" style={{ color: 'var(--accent)' }}>
              Top {rankings.length} Models
            </span>
          </div>

          {rankings.length === 0 ? (
            <div className="px-6 py-12 text-center space-y-3">
              <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                No traffic telemetry recorded for the 30-day window yet.
              </p>
              <p className="text-xs max-w-md mx-auto leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                Rankings update automatically as requests flow through the gateway. Browse available models or check live system health below.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <Link
                  href="/models"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold transition-opacity hover:opacity-90"
                  style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                >
                  Browse Models
                </Link>
                <Link
                  href="/status"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border text-xs font-medium transition-colors hover:bg-[var(--bg-main)]"
                  style={{ borderColor: 'var(--border-color)', color: 'var(--text-secondary)' }}
                >
                  Check Status
                </Link>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-color)', background: 'var(--bg-main)' }}>
                    <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-wider text-center w-12" style={{ color: 'var(--text-muted)' }}>
                      Rank
                    </th>
                    <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                      Model
                    </th>
                    <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-wider hidden md:table-cell" style={{ color: 'var(--text-muted)' }}>
                      Tier
                    </th>
                    <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-wider hidden lg:table-cell w-48" style={{ color: 'var(--text-muted)' }}>
                      Throughput Share
                    </th>
                    <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-wider text-right" style={{ color: 'var(--text-muted)' }}>
                      Tokens (30d)
                    </th>
                    <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-wider text-right hidden sm:table-cell" style={{ color: 'var(--text-muted)' }}>
                      Calls
                    </th>
                    <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-wider text-right hidden xl:table-cell" style={{ color: 'var(--text-muted)' }}>
                      Latency
                    </th>
                    <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-wider text-right" style={{ color: 'var(--text-muted)' }}>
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
                        className="transition-colors hover:bg-[var(--bg-main)]"
                        style={{ borderTop: '1px solid var(--border-subtle)' }}
                      >
                        <td className="px-4 py-3.5 text-center font-mono text-xs tabular-nums">
                          <span
                            className="inline-flex items-center justify-center w-6 h-6 rounded-full text-[11px] font-semibold"
                            style={{
                              background: item.rank <= 3 ? 'var(--accent-subtle)' : 'transparent',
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
                                    className="text-[10px] font-mono px-1.5 py-0.5 rounded shrink-0"
                                    style={{ background: 'var(--accent-subtle)', color: 'var(--accent)' }}
                                  >
                                    Free
                                  </span>
                                ) : null}
                              </Link>
                              <div className="font-mono text-[11px] truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                                {item.vendor} · {item.slug}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 hidden md:table-cell">
                          <span
                            className="font-mono text-[10px] uppercase px-2 py-0.5 rounded border"
                            style={{ borderColor: 'var(--border-color)', color: 'var(--text-muted)' }}
                          >
                            {item.tier}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 hidden lg:table-cell">
                          <div className="w-full h-2 rounded-full overflow-hidden" style={{ background: 'var(--border-subtle)' }}>
                            <div
                              className="h-full rounded-full"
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
                          <div className="flex items-center justify-end gap-1.5">
                            <Link
                              href={`/chat?model=${item.slug}`}
                              className="text-xs px-2.5 py-1 rounded-lg border font-medium transition-colors hover:bg-[var(--accent-subtle)]"
                              style={{ borderColor: 'var(--border-color)', color: 'var(--text-primary)' }}
                            >
                              Chat
                            </Link>
                            <Link
                              href={`/playground?model=${item.slug}`}
                              className="text-xs px-2.5 py-1 rounded-lg font-medium transition-opacity hover:opacity-80 hidden sm:inline-flex"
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
