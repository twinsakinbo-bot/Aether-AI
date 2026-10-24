import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ArrowRight,
  Check,
  CircleAlert,
  ShieldCheck,
  Activity,
  Zap,
  Cpu,
  Radio,
  Layers,
  Sparkles,
} from 'lucide-react';
import { GatewayShell } from '@/components/site/GatewayShell';
import { readStatus } from '@/lib/gateway/status';
import { ProviderMark } from '@/components/admin/ProviderMark';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'System Status · Real-Time Gateway Telemetry',
  description:
    'Live operational status of the Aether AI gateway: model availability, request success rate, p50/p95 latency, upstream backend health, and 7-day traffic reliability.',
};

function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US').format(Math.round(value));
}

function formatCompact(value: number): string {
  if (value < 1000) return formatNumber(value);
  return new Intl.NumberFormat('en-US', {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value);
}

function formatLatency(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '—';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

function formatDay(day: string): string {
  const date = new Date(`${day}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return day;
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(date);
}

export default async function StatusPage() {
  const status = await readStatus(7);

  const degraded = status.healthy && status.successRate < 0.95;
  const down = !status.healthy;

  const headline = down
    ? 'Gateway Service Interruption'
    : degraded
      ? 'Partial Failover Active'
      : 'All Gateway Systems Operational';

  const detail = down
    ? 'The gateway cannot read its own catalogue right now. Requests are refused rather than sent to a backend that might not answer.'
    : degraded
      ? 'Most requests are going through, and our automatic failover router is actively steering around elevated error rates.'
      : 'Every endpoint, failover ladder, and multimodal pipeline is online and routing live traffic at full speed.';

  const stats = [
    {
      label: 'Models live',
      value: formatNumber(status.modelsPublished),
      hint: `${formatNumber(status.freeModels)} free tier models active`,
      icon: Cpu,
    },
    {
      label: 'Requests, 24 hours',
      value: formatCompact(status.requests24h),
      hint: status.tokens24h > 0 ? `${formatCompact(status.tokens24h)} tokens processed` : 'metered across all routes',
      icon: Activity,
    },
    {
      label: 'Success rate',
      value: `${(status.successRate * 100).toFixed(1)}%`,
      hint: status.failovers24h > 0 ? `${status.failovers24h} failover recoveries` : 'rolling 24-hour window',
      icon: ShieldCheck,
    },
    {
      label: 'Median latency',
      value: formatLatency(status.p50LatencyMs),
      hint: `95th percentile at ${formatLatency(status.p95LatencyMs)}`,
      icon: Zap,
    },
  ];

  const peak = status.daily.reduce((max, day) => Math.max(max, day.requests), 0);

  return (
    <GatewayShell width="wide">
      <div className="pt-12 sm:pt-20 pb-24 sm:pb-32">
        {/* Status Hero Banner */}
        <div
          className="rounded-3xl border p-6 sm:p-10 mb-10 relative overflow-hidden"
          style={{
            borderColor: down
              ? 'color-mix(in srgb, #ef4444 40%, var(--border-color))'
              : degraded
                ? 'color-mix(in srgb, #f59e0b 40%, var(--border-color))'
                : 'color-mix(in srgb, var(--accent) 35%, var(--border-color))',
            background: down
              ? 'radial-gradient(800px circle at 10% 0%, rgba(239, 68, 68, 0.12), transparent 65%), var(--bg-surface)'
              : degraded
                ? 'radial-gradient(800px circle at 10% 0%, rgba(245, 158, 11, 0.12), transparent 65%), var(--bg-surface)'
                : 'radial-gradient(800px circle at 10% 0%, var(--accent-subtle), transparent 65%), var(--bg-surface)',
          }}
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="flex items-start gap-4">
              <div
                className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 border"
                style={{
                  borderColor: down
                    ? 'rgba(239, 68, 68, 0.4)'
                    : degraded
                      ? 'rgba(245, 158, 11, 0.4)'
                      : 'color-mix(in srgb, var(--accent) 40%, var(--border-color))',
                  background: down
                    ? 'rgba(239, 68, 68, 0.12)'
                    : degraded
                      ? 'rgba(245, 158, 11, 0.12)'
                      : 'var(--accent-subtle)',
                }}
              >
                {down || degraded ? (
                  <CircleAlert
                    className="w-6 h-6"
                    style={{ color: degraded ? '#f59e0b' : '#ef4444' }}
                    aria-hidden="true"
                  />
                ) : (
                  <Check className="w-6 h-6" style={{ color: 'var(--accent)' }} aria-hidden="true" />
                )}
              </div>

              <div>
                <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-wider mb-1.5" style={{ color: 'var(--accent)' }}>
                  <Radio className="w-3.5 h-3.5 animate-pulse" aria-hidden="true" />
                  Live Gateway Telemetry
                </div>
                <h1 className="font-display text-2xl sm:text-4xl font-semibold tracking-tight leading-tight">
                  {headline}
                </h1>
                <p
                  className="text-sm sm:text-[15px] leading-relaxed max-w-[60ch] mt-2"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {detail}
                </p>
              </div>
            </div>

            <div
              className="rounded-2xl border px-4 py-3 self-start md:self-center shrink-0"
              style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}
            >
              <div className="text-[10px] font-mono uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                24H Reliability
              </div>
              <div className="font-mono text-xl font-semibold tabular-nums mt-0.5" style={{ color: 'var(--accent)' }}>
                {(status.successRate * 100).toFixed(2)}%
              </div>
            </div>
          </div>
        </div>

        {/* 4 Telemetry Metric Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-10">
          {stats.map((stat) => {
            const Icon = stat.icon;
            return (
              <div
                key={stat.label}
                className="rounded-2xl border p-5"
                style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
              >
                <div className="flex items-center justify-between">
                  <p
                    className="text-[11px] font-mono uppercase tracking-wider"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {stat.label}
                  </p>
                  <Icon className="w-4 h-4" style={{ color: 'var(--accent)' }} aria-hidden="true" />
                </div>
                <p className="font-display text-2xl sm:text-3xl font-semibold tabular-nums mt-2.5">
                  {stat.value}
                </p>
                <p className="text-xs mt-1.5" style={{ color: 'var(--text-muted)' }}>
                  {stat.hint}
                </p>
              </div>
            );
          })}
        </div>

        {/* Subsystem Uptime Matrix (with Real 24h Hourly Bars) */}
        <section aria-labelledby="subsystems-heading" className="mb-10">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2
                id="subsystems-heading"
                className="font-display text-lg font-semibold tracking-tight"
              >
                Gateway Subsystems
              </h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                Live latency and hourly health distribution over the past 24 hours
              </p>
            </div>
            <span className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
              24-hour hourly health strip
            </span>
          </div>

          <div
            className="rounded-2xl border divide-y overflow-hidden"
            style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
          >
            {status.subsystems.map((sub) => (
              <div
                key={sub.name}
                className="p-4 sm:px-6 sm:py-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{
                        background:
                          sub.state === 'Outage'
                            ? '#ef4444'
                            : sub.state === 'Degraded'
                            ? '#f59e0b'
                            : 'var(--accent)',
                      }}
                    />
                    <p className="font-medium text-sm">{sub.name}</p>
                  </div>
                  <p className="font-mono text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
                    {sub.route}
                  </p>
                </div>

                <div className="flex items-center justify-between md:justify-end gap-4">
                  {/* Real 24-hour visual uptime strip */}
                  <div className="hidden sm:flex items-center gap-1" aria-label="Hourly uptime strip">
                    {sub.hourlyUptime.map((bucket, idx) => {
                      const isIdle = bucket.status === 'idle';
                      const isOk = bucket.status === 'ok';
                      const isDegraded = bucket.status === 'degraded';
                      const isError = bucket.status === 'error';

                      const barBg = isError
                        ? '#ef4444'
                        : isDegraded
                        ? '#f59e0b'
                        : isOk
                        ? 'var(--accent)'
                        : 'color-mix(in srgb, var(--accent) 30%, transparent)';

                      const tooltipText = isIdle
                        ? `Hour ${bucket.hour}:00 UTC · System idle (0 req)`
                        : `Hour ${bucket.hour}:00 UTC · ${bucket.requests} requests · ${bucket.errors} errors (${((1 - bucket.errors / bucket.requests) * 100).toFixed(0)}% ok)`;

                      return (
                        <span
                          key={idx}
                          title={tooltipText}
                          className="w-1.5 h-5 rounded-sm cursor-help transition-all hover:scale-110"
                          style={{
                            background: barBg,
                            opacity: isIdle ? 0.35 : isError ? 1 : 0.9,
                          }}
                        />
                      );
                    })}
                  </div>

                  <span className="font-mono text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
                    {formatLatency(sub.p50LatencyMs)}
                  </span>

                  <span
                    className="text-[11px] font-mono font-medium px-2.5 py-1 rounded-full"
                    style={{
                      background:
                        sub.state === 'Outage'
                          ? 'rgba(239, 68, 68, 0.12)'
                          : sub.state === 'Degraded'
                          ? 'rgba(245, 158, 11, 0.12)'
                          : 'var(--accent-subtle)',
                      color:
                        sub.state === 'Outage'
                          ? '#ef4444'
                          : sub.state === 'Degraded'
                          ? '#f59e0b'
                          : 'var(--accent)',
                    }}
                  >
                    {sub.state}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Upstream Providers & Backends Real Health Section */}
        {status.providers.length > 0 && (
          <section aria-labelledby="providers-heading" className="mb-10">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2
                  id="providers-heading"
                  className="font-display text-lg font-semibold tracking-tight"
                >
                  Active Upstream Backends &amp; Inference Providers
                </h2>
                <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  Live health probe status, latency, and 24-hour metered traffic per backend
                </p>
              </div>
              <span className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
                {status.providers.filter((p) => p.status === 'HEALTHY').length} of {status.providers.length} healthy
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {status.providers.map((p) => {
                const isHealthy = p.status === 'HEALTHY';
                const isDegraded = p.status === 'DEGRADED';
                const statusColor = isHealthy ? 'var(--accent)' : isDegraded ? '#f59e0b' : '#ef4444';
                const statusBg = isHealthy
                  ? 'var(--accent-subtle)'
                  : isDegraded
                  ? 'rgba(245, 158, 11, 0.12)'
                  : 'rgba(239, 68, 68, 0.12)';

                return (
                  <div
                    key={p.name}
                    className="rounded-2xl border p-4 flex flex-col justify-between gap-3.5 transition-all"
                    style={{
                      borderColor: 'var(--border-color)',
                      background: 'var(--bg-surface)',
                    }}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <ProviderMark name={p.name} displayName={p.displayName} size={30} />
                        <div className="min-w-0">
                          <p className="font-semibold text-sm truncate">{p.displayName}</p>
                          <p className="font-mono text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                            {p.name}
                          </p>
                        </div>
                      </div>
                      <span
                        className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-mono font-medium shrink-0"
                        style={{ background: statusBg, color: statusColor }}
                      >
                        <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: statusColor }} />
                        {p.status}
                      </span>
                    </div>

                    <div
                      className="grid grid-cols-3 gap-2 pt-2.5 text-center text-[10px] font-mono border-t"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <div>
                        <span className="block text-[9px] uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                          Probe Latency
                        </span>
                        <span className="font-semibold mt-0.5 block" style={{ color: 'var(--text-primary)' }}>
                          {p.latencyMs > 0 ? `${p.latencyMs} ms` : '—'}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[9px] uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                          24h Traffic
                        </span>
                        <span className="font-semibold mt-0.5 block" style={{ color: 'var(--text-primary)' }}>
                          {formatNumber(p.requests24h)} req
                        </span>
                      </div>
                      <div>
                        <span className="block text-[9px] uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                          Success Rate
                        </span>
                        <span
                          className="font-semibold mt-0.5 block"
                          style={{
                            color:
                              p.requests24h > 0 && p.successRate < 0.95
                                ? '#f59e0b'
                                : 'var(--text-primary)',
                          }}
                        >
                          {p.requests24h > 0 ? `${(p.successRate * 100).toFixed(0)}%` : '100%'}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* 7-Day Traffic & Reliability Timeline */}
        <section aria-labelledby="traffic-heading" className="mb-12">
          <div className="flex items-center justify-between mb-4">
            <h2
              id="traffic-heading"
              className="font-display text-lg font-semibold tracking-tight"
            >
              Traffic &amp; Reliability · Last 7 Days
            </h2>
            <span className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
              UTC daily rollup
            </span>
          </div>

          <div
            className="rounded-2xl border p-5 sm:p-6"
            style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
          >
            {status.daily.length === 0 ? (
              <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                No traffic recorded yet.
              </p>
            ) : (
              <div className="space-y-3.5">
                {status.daily.map((day) => {
                  const height = peak > 0 ? Math.max(4, Math.round((day.requests / peak) * 100)) : 4;
                  const errorShare = day.requests > 0 ? day.errors / day.requests : 0;
                  const daySuccess = day.requests > 0 ? ((1 - errorShare) * 100).toFixed(1) : '100.0';

                  return (
                    <div key={day.date} className="flex items-center gap-3 sm:gap-4">
                      <span
                        className="text-xs font-mono w-24 shrink-0"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {formatDay(day.date)}
                      </span>
                      <span
                        className="flex-1 h-7 rounded-lg overflow-hidden p-0.5"
                        style={{ background: 'var(--bg-main)', border: '1px solid var(--border-subtle)' }}
                        title={`${day.requests} requests, ${day.errors} errors, ${formatNumber(day.tokens)} tokens`}
                      >
                        <span
                          className="block h-full rounded-md transition-all"
                          style={{
                            width: `${height}%`,
                            background: errorShare > 0.05 ? '#f59e0b' : 'var(--accent)',
                            opacity: 0.9,
                          }}
                        />
                      </span>
                      <span
                        className="hidden sm:inline-block text-[11px] font-mono tabular-nums w-20 text-right shrink-0"
                        style={{ color: errorShare > 0.05 ? '#f59e0b' : 'var(--accent)' }}
                      >
                        {daySuccess}% ok
                      </span>
                      <span
                        className="text-xs font-mono tabular-nums w-20 text-right shrink-0"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {formatNumber(day.requests)} req
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            <p className="text-xs mt-5 pt-4 leading-relaxed" style={{ borderTop: '1px solid var(--border-subtle)', color: 'var(--text-muted)' }}>
              Requests counted at the gateway across every account and published model. Upstream routing and provider failover happen transparently behind a single unified contract.
            </p>
          </div>
        </section>

        {/* Incident / Support Callout */}
        <div
          className="rounded-2xl border p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6"
          style={{
            borderColor: 'color-mix(in srgb, var(--accent) 25%, var(--border-color))',
            background: 'linear-gradient(160deg, var(--accent-subtle), transparent 65%)',
          }}
        >
          <div>
            <h2 className="font-display text-lg font-semibold tracking-tight mb-1.5">
              Seeing unexpected latency or model errors?
            </h2>
            <p className="text-sm leading-relaxed max-w-[56ch]" style={{ color: 'var(--text-secondary)' }}>
              Share the model slug and timestamp with us. Every gateway call is logged with full failover diagnostics so we can inspect and resolve issues immediately.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <Link
              href="/rankings"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border text-xs font-semibold transition-colors hover:bg-[var(--bg-surface)]"
              style={{ borderColor: 'var(--border-color)', color: 'var(--text-primary)' }}
            >
              View Rankings
            </Link>
            <Link
              href="/contact"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-opacity hover:opacity-85"
              style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
            >
              Report an Issue
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </GatewayShell>
  );
}
