import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, CircleAlert } from 'lucide-react';
import { GatewayShell } from '@/components/site/GatewayShell';
import { readStatus } from '@/lib/gateway/status';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'System Status · Real-Time Gateway Telemetry',
  description:
    'Live operational status of the Aether AI gateway: model availability, request success rate, p50/p95 latency, subsystem health, and 7-day traffic reliability.',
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
    ? 'Gateway service interruption'
    : degraded
      ? 'Partial failover active'
      : 'All gateway systems operational';

  const detail = down
    ? 'The gateway cannot read its catalogue right now. Requests are refused rather than sent to a backend that might not answer.'
    : degraded
      ? 'Most requests are succeeding, and the failover router is actively steering around elevated error rates.'
      : 'Every endpoint, failover ladder, and multimodal pipeline is online and routing live traffic.';

  const reliabilityValue = down ? 'Offline' : `${(status.successRate * 100).toFixed(2)}%`;
  const formattedSuccessRate = down ? '—' : `${(status.successRate * 100).toFixed(1)}%`;

  const fallbackSubsystems = [
    { name: 'Chat Completions API', route: 'POST /api/v1/chat/completions' },
    { name: 'Anthropic Messages Wire API', route: 'POST /api/v1/messages' },
    { name: 'Playground & AI Chat Runtime', route: 'POST /api/playground' },
    { name: 'Model Catalog & Live Discovery', route: 'GET /api/v1/models' },
  ];

  const stats = [
    {
      label: 'Models live',
      value: down ? '—' : formatNumber(status.modelsPublished),
      hint: down
        ? 'Catalogue read unavailable'
        : `${formatNumber(status.freeModels)} free-tier models active`,
    },
    {
      label: 'Requests (24h)',
      value: down ? '—' : formatCompact(status.requests24h),
      hint: down
        ? 'Telemetry unavailable offline'
        : status.tokens24h > 0
          ? `${formatCompact(status.tokens24h)} tokens processed`
          : 'Metered across all routes',
    },
    {
      label: 'Success rate',
      value: formattedSuccessRate,
      hint: down
        ? 'Paused during interruption'
        : status.failovers24h > 0
          ? `${status.failovers24h} failover recoveries`
          : 'Rolling 24-hour window',
    },
    {
      label: 'Median latency',
      value: formatLatency(status.p50LatencyMs),
      hint: `95th percentile at ${formatLatency(status.p95LatencyMs)}`,
    },
  ];

  const peak = status.daily.reduce((max, day) => Math.max(max, day.requests), 0);
  const dotColor = down ? 'var(--danger)' : degraded ? 'var(--warning)' : 'var(--success)';

  return (
    <GatewayShell width="wide">
      <div className="pt-12 sm:pt-16 pb-24 sm:pb-32">
        {/* Status Header Card */}
        <div
          className="aether-card p-6 sm:p-8 mb-10"
          style={{
            borderColor: down
              ? 'color-mix(in srgb, var(--danger) 40%, var(--border-color))'
              : degraded
                ? 'color-mix(in srgb, var(--warning) 40%, var(--border-color))'
                : 'var(--border-color)',
          }}
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div>
              <div className="inline-flex items-center gap-2 text-xs font-mono mb-3" style={{ color: 'var(--text-secondary)' }}>
                <span className="w-2 h-2 rounded-full" style={{ background: dotColor }} aria-hidden="true" />
                <span>{down ? 'Outage' : degraded ? 'Degraded' : 'Operational'} · Live gateway telemetry</span>
              </div>
              <h1 className="font-display text-2xl sm:text-4xl font-medium tracking-[-0.02em] leading-tight">
                {headline}
              </h1>
              <p
                className="text-sm sm:text-[15px] leading-relaxed max-w-[60ch] mt-2.5"
                style={{ color: 'var(--text-secondary)' }}
              >
                {detail}
              </p>
            </div>

            <div
              className="rounded-xl border px-4 py-3 self-start md:self-center shrink-0"
              style={{
                borderColor: down
                  ? 'color-mix(in srgb, var(--danger) 35%, var(--border-color))'
                  : 'var(--border-color)',
                background: 'var(--bg-main)',
              }}
            >
              <div className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
                {down ? 'Telemetry status' : '24h reliability'}
              </div>
              <div
                className="font-mono text-2xl font-medium tabular-nums mt-0.5"
                style={{
                  color: down
                    ? 'var(--danger)'
                    : degraded
                      ? 'var(--warning)'
                      : 'var(--accent)',
                }}
              >
                {reliabilityValue}
              </div>
            </div>
          </div>
        </div>

        {/* 4 Pure Numeric Telemetry Stat Cards */}
        <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-10">
          {stats.map((stat) => (
            <div key={stat.label} className="aether-card p-5">
              <dt className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
                {stat.label}
              </dt>
              <dd className="font-display text-2xl sm:text-3xl font-medium tabular-nums mt-2">
                {stat.value}
              </dd>
              <dd className="text-xs mt-1.5" style={{ color: 'var(--text-muted)' }}>
                {stat.hint}
              </dd>
            </div>
          ))}
        </dl>

        {/* Subsystem Uptime Matrix (24h Hourly Bars) */}
        <section aria-labelledby="subsystems-heading" className="mb-10">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2
                id="subsystems-heading"
                className="font-display text-lg font-medium tracking-[-0.015em]"
              >
                Gateway subsystems
              </h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                Live latency and hourly health distribution over the past 24 hours
              </p>
            </div>
            <span className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
              24-hour hourly strip
            </span>
          </div>

          <div className="aether-card divide-y overflow-hidden">
            {status.subsystems.length === 0 ? (
              <>
                <div className="p-4 sm:px-6 flex items-center gap-3" style={{ background: 'var(--danger-subtle)' }}>
                  <CircleAlert className="w-4 h-4 shrink-0" strokeWidth={1.5} style={{ color: 'var(--danger)' }} aria-hidden="true" />
                  <p className="text-xs sm:text-sm" style={{ color: 'var(--text-primary)' }}>
                    Subsystem telemetry could not be loaded because the primary catalogue store is currently unreachable.
                  </p>
                </div>
                {fallbackSubsystems.map((sub) => (
                  <div
                    key={sub.name}
                    className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ background: 'var(--danger)' }}
                        />
                        <p className="font-medium text-sm">{sub.name}</p>
                      </div>
                      <p className="font-mono text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
                        {sub.route}
                      </p>
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-4">
                      <span className="font-mono text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
                        —
                      </span>
                      <span className="text-xs font-mono" style={{ color: 'var(--danger)' }}>
                        Unavailable
                      </span>
                    </div>
                  </div>
                ))}
              </>
            ) : (
              status.subsystems.map((sub) => {
                const subColor =
                  sub.state === 'Outage'
                    ? 'var(--danger)'
                    : sub.state === 'Degraded'
                      ? 'var(--warning)'
                      : 'var(--success)';

                return (
                  <div
                    key={sub.name}
                    className="p-4 sm:px-6 flex flex-col md:flex-row md:items-center justify-between gap-4"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2.5">
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ background: subColor }} />
                        <p className="font-medium text-sm">{sub.name}</p>
                      </div>
                      <p className="font-mono text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
                        {sub.route}
                      </p>
                    </div>

                    <div className="flex items-center justify-between md:justify-end gap-4">
                      <div className="hidden sm:flex items-center gap-1" aria-label="Hourly uptime strip">
                        {sub.hourlyUptime.map((bucket, idx) => {
                          const isIdle = bucket.status === 'idle';
                          const isOk = bucket.status === 'ok';
                          const isDegraded = bucket.status === 'degraded';
                          const isError = bucket.status === 'error';

                          const barBg = isError
                            ? 'var(--danger)'
                            : isDegraded
                            ? 'var(--warning)'
                            : isOk
                            ? 'var(--success)'
                            : 'var(--border-strong)';

                          const tooltipText = isIdle
                            ? `Hour ${bucket.hour}:00 UTC · Idle (0 req)`
                            : `Hour ${bucket.hour}:00 UTC · ${bucket.requests} requests · ${bucket.errors} errors (${((1 - bucket.errors / bucket.requests) * 100).toFixed(0)}% ok)`;

                          return (
                            <span
                              key={idx}
                              title={tooltipText}
                              className="w-1.5 h-5 rounded-sm"
                              style={{
                                background: barBg,
                                opacity: isIdle ? 0.35 : 0.9,
                              }}
                            />
                          );
                        })}
                      </div>

                      <span className="font-mono text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
                        {formatLatency(sub.p50LatencyMs)}
                      </span>

                      <span className="text-xs font-mono" style={{ color: subColor }}>
                        {sub.state}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* 7-Day Traffic & Reliability Timeline */}
        <section aria-labelledby="traffic-heading" className="mb-12">
          <div className="flex items-center justify-between mb-4">
            <h2
              id="traffic-heading"
              className="font-display text-lg font-medium tracking-[-0.015em]"
            >
              Traffic &amp; reliability · Last 7 days
            </h2>
            <span className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
              UTC daily rollup
            </span>
          </div>

          <div className="aether-card p-6">
            {status.daily.length === 0 ? (
              <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                No traffic recorded yet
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
                          className="block h-full rounded-md"
                          style={{
                            width: `${height}%`,
                            background: errorShare > 0.05 ? 'var(--warning)' : 'var(--accent)',
                            opacity: 0.9,
                          }}
                        />
                      </span>
                      <span
                        className="hidden sm:inline-block text-xs font-mono tabular-nums w-20 text-right shrink-0"
                        style={{ color: errorShare > 0.05 ? 'var(--warning)' : 'var(--success)' }}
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

            <p
              className="text-xs mt-5 pt-4 leading-relaxed"
              style={{ borderTop: '1px solid var(--border-subtle)', color: 'var(--text-muted)' }}
            >
              Requests counted at the gateway across every account and published model. Routing and automatic failover happen behind a single unified contract.
            </p>
          </div>
        </section>

        {/* Incident / Support Callout */}
        <div className="aether-card p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div>
            <h2 className="font-display text-lg font-medium tracking-[-0.015em] mb-1.5">
              Seeing unexpected latency or model errors?
            </h2>
            <p className="text-sm leading-relaxed max-w-[56ch]" style={{ color: 'var(--text-secondary)' }}>
              Share the model slug and timestamp with us. Every gateway call is logged with failover diagnostics so we can inspect and resolve issues promptly.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <Link href="/rankings" className="btn btn-sm">
              View rankings
            </Link>
            <Link href="/contact" className="btn btn-primary btn-sm">
              Report an issue
              <ArrowRight className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </GatewayShell>
  );
}
