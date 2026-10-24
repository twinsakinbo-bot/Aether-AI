import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Trophy } from 'lucide-react';
import { GatewayShell } from '@/components/site/GatewayShell';
import { VendorMark } from '@/components/gateway/VendorMark';
import { getModelRankings } from '@/lib/gateway/rankings';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Model Rankings',
  description: 'Most used models on the gateway ranked by traffic and token volume.',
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

  return (
    <GatewayShell width="wide">
      <div className="pt-14 sm:pt-20 pb-24 sm:pb-32">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
          <div>
            <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-wider mb-3" style={{ color: 'var(--accent)' }}>
              <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
              Traffic Leaderboard
            </div>
            <h1 className="font-display text-[2rem] sm:text-[2.6rem] font-semibold tracking-tight leading-[1.06]">
              Model Rankings
            </h1>
            <p className="text-[14px] sm:text-[15px] mt-2 max-w-[60ch]" style={{ color: 'var(--text-secondary)' }}>
              Models sorted by monthly token throughput and total requests across the gateway.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/compare"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors hover:bg-[var(--accent-subtle)]"
              style={{ borderColor: 'var(--border-color)', color: 'var(--text-primary)' }}
            >
              Compare models
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
            <Link
              href="/models"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-opacity hover:opacity-90"
              style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
            >
              Browse all models
            </Link>
          </div>
        </div>

        <div
          className="rounded-2xl border overflow-hidden"
          style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-color)' }}>
                  <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-wider text-center w-12" style={{ color: 'var(--text-muted)' }}>
                    #
                  </th>
                  <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                    Model
                  </th>
                  <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-wider hidden sm:table-cell" style={{ color: 'var(--text-muted)' }}>
                    Maker
                  </th>
                  <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-wider hidden md:table-cell" style={{ color: 'var(--text-muted)' }}>
                    Tier
                  </th>
                  <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-wider text-right" style={{ color: 'var(--text-muted)' }}>
                    Tokens (30d)
                  </th>
                  <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-wider text-right hidden sm:table-cell" style={{ color: 'var(--text-muted)' }}>
                    Calls
                  </th>
                  <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-wider text-right hidden lg:table-cell" style={{ color: 'var(--text-muted)' }}>
                    Latency
                  </th>
                  <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-wider text-right" style={{ color: 'var(--text-muted)' }}>
                    Action
                  </th>
                </tr>
              </thead>
              <tbody>
                {rankings.map((item) => (
                  <tr
                    key={item.slug}
                    className="transition-colors hover:bg-[var(--bg-main)]"
                    style={{ borderTop: '1px solid var(--border-subtle)' }}
                  >
                    <td className="px-4 py-3.5 text-center font-mono text-xs tabular-nums" style={{ color: item.rank <= 3 ? 'var(--accent)' : 'var(--text-muted)' }}>
                      {item.rank}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-3">
                        <VendorMark vendor={item.vendor} size={24} />
                        <div className="min-w-0">
                          <Link
                            href={`/models/${item.slug}`}
                            className="font-medium hover:underline flex items-center gap-2 truncate"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            <span>{item.displayName}</span>
                            {item.isFree ? (
                              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded" style={{ background: 'var(--accent-subtle)', color: 'var(--accent)' }}>
                                Free
                              </span>
                            ) : null}
                          </Link>
                          <div className="font-mono text-[11px] truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                            {item.slug}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 hidden sm:table-cell text-xs" style={{ color: 'var(--text-secondary)' }}>
                      {item.vendor}
                    </td>
                    <td className="px-4 py-3.5 hidden md:table-cell">
                      <span className="font-mono text-[10px] uppercase px-2 py-0.5 rounded border" style={{ borderColor: 'var(--border-color)', color: 'var(--text-muted)' }}>
                        {item.tier}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums">
                      {formatCompact(item.totalTokens)}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums hidden sm:table-cell" style={{ color: 'var(--text-secondary)' }}>
                      {formatCompact(item.requestCount)}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums hidden lg:table-cell" style={{ color: 'var(--text-muted)' }}>
                      {formatLatency(item.avgLatencyMs)}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Link
                          href={`/playground?model=${item.slug}`}
                          className="text-xs px-2.5 py-1 rounded-lg border font-medium transition-colors hover:bg-[var(--accent-subtle)]"
                          style={{ borderColor: 'var(--border-color)', color: 'var(--text-secondary)' }}
                        >
                          Try
                        </Link>
                        <Link
                          href={`/compare?models=${item.slug}`}
                          className="text-xs px-2.5 py-1 rounded-lg font-medium transition-opacity hover:opacity-80"
                          style={{ color: 'var(--accent)' }}
                        >
                          Compare
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </GatewayShell>
  );
}
