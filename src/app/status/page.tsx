import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Check, CircleAlert } from 'lucide-react';
import { GatewayShell } from '@/components/site/GatewayShell';
import { readStatus } from '@/lib/gateway/status';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Status',
  description:
    'Whether the Aether gateway is serving requests, how fast they come back, and how much of the catalogue is live.',
};

/**
 * The status page.
 *
 * It reports the gateway, not the backends behind it. How many models are
 * live, whether requests are going through, and how fast they come back. The
 * suppliers are the operator's business.
 */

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
    ? 'The gateway is not answering'
    : degraded
      ? 'Some requests are failing'
      : 'All systems operational';

  const detail = down
    ? 'The gateway cannot read its own catalogue right now. Requests are refused rather than sent to a backend that might not answer.'
    : degraded
      ? 'Most requests are going through, but a share of them are failing. The gateway is failing over to another backend that serves the same model.'
      : 'Requests are going through, the catalogue is live, and the failover ladder is in place.';

  const stats = [
    { label: 'Models live', value: formatNumber(status.modelsPublished), hint: `${formatNumber(status.freeModels)} of them free` },
    { label: 'Requests, 24 hours', value: formatCompact(status.requests24h), hint: 'served through the gateway' },
    { label: 'Success rate', value: `${(status.successRate * 100).toFixed(1)}%`, hint: 'last 24 hours' },
    { label: 'Median latency', value: formatLatency(status.p50LatencyMs), hint: `95th at ${formatLatency(status.p95LatencyMs)}` },
  ];

  const peak = status.daily.reduce((max, day) => Math.max(max, day.requests), 0);

  return (
    <GatewayShell width="narrow">
      <div className="pt-14 sm:pt-20 pb-24 sm:pb-32">
        <p
          className="text-[11px] font-mono uppercase tracking-wider mb-4"
          style={{ color: 'var(--accent)' }}
        >
          Status
        </p>

        <h1 className="font-display text-[2rem] sm:text-[2.6rem] font-semibold tracking-tight leading-[1.06] mb-5">
          {headline}
        </h1>
        <p
          className="text-[15px] sm:text-[16px] leading-relaxed max-w-[56ch] mb-10"
          style={{ color: 'var(--text-secondary)' }}
        >
          {detail}
        </p>

        <div
          className="rounded-2xl border p-5 sm:p-6 mb-10"
          style={{
            borderColor: down
              ? 'color-mix(in srgb, #ef4444 35%, var(--border-color))'
              : degraded
                ? 'color-mix(in srgb, #f59e0b 35%, var(--border-color))'
                : 'color-mix(in srgb, var(--accent) 30%, var(--border-color))',
            background: 'var(--bg-surface)',
          }}
        >
          <div className="flex items-start gap-3">
            {down || degraded ? (
              <CircleAlert
                className="w-5 h-5 shrink-0 mt-0.5"
                style={{ color: degraded ? '#f59e0b' : '#ef4444' }}
                aria-hidden="true"
              />
            ) : (
              <Check
                className="w-5 h-5 shrink-0 mt-0.5"
                style={{ color: 'var(--accent)' }}
                aria-hidden="true"
              />
            )}
            <div className="min-w-0">
              <p className="text-[14px] font-medium">Gateway</p>
              <p className="text-[13px] mt-1 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                The catalogue, the routing, the metering and the failover ladder.
                Every request is metered and every request is logged.
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 mb-12">
          {stats.map((stat) => (
            <div
              key={stat.label}
              className="rounded-2xl border px-4 py-4"
              style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
            >
              <p
                className="text-[10px] font-mono uppercase tracking-wider"
                style={{ color: 'var(--text-muted)' }}
              >
                {stat.label}
              </p>
              <p className="font-display text-xl sm:text-2xl font-semibold tabular-nums mt-1.5">
                {stat.value}
              </p>
              <p className="text-[11px] mt-1" style={{ color: 'var(--text-muted)' }}>
                {stat.hint}
              </p>
            </div>
          ))}
        </div>

        <section aria-labelledby="traffic-heading" className="mb-12">
          <h2
            id="traffic-heading"
            className="font-display text-lg font-semibold tracking-tight mb-4"
          >
            Traffic, last seven days
          </h2>

          <div
            className="rounded-2xl border p-5 sm:p-6"
            style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
          >
            {status.daily.length === 0 ? (
              <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                No traffic recorded yet.
              </p>
            ) : (
              <div className="space-y-3">
                {status.daily.map((day) => {
                  const height = peak > 0 ? Math.round((day.requests / peak) * 100) : 0;
                  const errorShare = day.requests > 0 ? day.errors / day.requests : 0;

                  return (
                    <div key={day.date} className="flex items-center gap-3">
                      <span
                        className="text-[11px] font-mono w-24 shrink-0"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {formatDay(day.date)}
                      </span>
                      <span
                        className="flex-1 h-6 rounded-md overflow-hidden"
                        style={{ background: 'var(--border-subtle)' }}
                        title={`${day.requests} requests, ${day.errors} errors`}
                      >
                        <span
                          className="block h-full"
                          style={{
                            width: `${height}%`,
                            background: errorShare > 0.05 ? '#f59e0b' : 'var(--accent)',
                            opacity: 0.85,
                          }}
                        />
                      </span>
                      <span
                        className="text-[11px] font-mono tabular-nums w-16 text-right shrink-0"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {formatNumber(day.requests)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            <p className="text-[11.5px] mt-4 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              Requests counted at the gateway, across every account and every model. The
              backends that serve them are not named, because that is the operator's
              business and not a caller's.
            </p>
          </div>
        </section>

        <div
          className="rounded-2xl border p-6 sm:p-8"
          style={{
            borderColor: 'color-mix(in srgb, var(--accent) 22%, var(--border-color))',
            background: 'linear-gradient(160deg, var(--accent-subtle), transparent 62%)',
          }}
        >
          <h2 className="font-display text-lg font-semibold tracking-tight mb-3">
            Something is not right
          </h2>
          <p className="text-[14px] leading-relaxed mb-5 max-w-[52ch]" style={{ color: 'var(--text-secondary)' }}>
            Tell us what you saw and which model you asked for. The request log has the
            detail on our side, including the backend and the reason it refused.
          </p>
          <Link
            href="/contact"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-opacity hover:opacity-80"
            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
          >
            Report a problem
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </GatewayShell>
  );
}
