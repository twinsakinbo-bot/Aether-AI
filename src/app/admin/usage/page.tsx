import { UsageChart } from '@/components/admin/UsageChart';
import { AdminSessionPending } from '@/components/admin/AdminSessionPending';
import {
  Badge,
  SectionTitle,
  StatCard,
  formatCompact,
  formatLatency,
  formatNumber,
  formatTimestamp,
} from '@/components/admin/ui';
import { readUsage } from '../_lib/data';
import { resolveAdminState } from '../_lib/auth';

export const dynamic = 'force-dynamic';

/**
 * Usage analytics.
 *
 * `GET /api/usage` is scoped to the signed-in user, so an operator-wide view
 * has to read the `GatewayRequest` table itself.
 */
export default async function AdminUsagePage() {
  // The request log is only read after the role check.
  const state = await resolveAdminState();
  if (state.kind !== 'admin') return <AdminSessionPending />;

  const usage = await readUsage(30);
  const { totals, daily, recent } = usage;

  const stats = [
    {
      label: 'Requests this month',
      value: formatNumber(totals.requests),
      hint: 'Since the first of the month',
    },
    {
      label: 'Tokens used',
      value: formatCompact(totals.tokens),
      hint: 'Input and output combined',
    },
    {
      label: 'Errors',
      value: formatNumber(totals.errors),
      hint: totals.requests > 0
        ? `${((totals.errors / totals.requests) * 100).toFixed(1)}% of requests`
        : 'No requests yet',
    },
    {
      label: 'Average latency',
      value: formatLatency(totals.avgLatencyMs),
      hint: 'Across every provider',
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight">
          Usage
        </h1>
        <p className="text-sm mt-1.5" style={{ color: 'var(--text-secondary)' }}>
          Everything the gateway has served, across every account.
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {stats.map((stat) => (
          <StatCard key={stat.label} label={stat.label} value={stat.value} hint={stat.hint} />
        ))}
      </div>

      <section
        className="rounded-2xl border p-5 sm:p-6"
        style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
      >
        <SectionTitle hint="Tokens billed by the providers over the last 30 days.">
          Daily tokens
        </SectionTitle>
        <UsageChart data={daily} />
      </section>

      <section>
        <SectionTitle hint="The 50 most recent requests the gateway handled.">
          Recent requests
        </SectionTitle>

        {recent.length === 0 ? (
          <div
            className="rounded-2xl border p-6 text-sm"
            style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
          >
            <p style={{ color: 'var(--text-secondary)' }}>No requests recorded yet.</p>
          </div>
        ) : (
          <div
            className="rounded-2xl border overflow-hidden"
            style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] md:min-w-[760px] text-sm">
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-color)' }}>
                    <th
                      className="text-left font-mono uppercase tracking-wider text-[10px] px-4 py-3 whitespace-nowrap"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      Time
                    </th>
                    <th
                      className="text-left font-mono uppercase tracking-wider text-[10px] px-4 py-3 whitespace-nowrap"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      Model
                    </th>
                    <th
                      className="text-left font-mono uppercase tracking-wider text-[10px] px-4 py-3 whitespace-nowrap hidden md:table-cell"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      Provider
                    </th>
                    <th
                      className="text-left font-mono uppercase tracking-wider text-[10px] px-4 py-3 whitespace-nowrap"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      Status
                    </th>
                    <th
                      className="text-left font-mono uppercase tracking-wider text-[10px] px-4 py-3 whitespace-nowrap"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      Latency
                    </th>
                    <th
                      className="text-right font-mono uppercase tracking-wider text-[10px] px-4 py-3 whitespace-nowrap"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      Tokens
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map((request) => (
                    <tr
                      key={request.id}
                      style={{ borderTop: '1px solid var(--border-subtle)' }}
                      className="align-middle"
                    >
                      <td className="px-4 py-3">
                        <span className="font-mono text-[11px] whitespace-nowrap">
                          {formatTimestamp(request.createdAt)}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-mono text-[11px] block max-w-[220px] truncate">
                          {request.modelSlug}
                        </span>
                      </td>
                      <td className="px-4 py-3 hidden md:table-cell">
                        <span className="font-mono text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                          {request.provider}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {request.status === 'SUCCESS' ? (
                          <Badge tone="success">{request.statusCode ?? 'ok'}</Badge>
                        ) : (
                          <Badge>{request.statusCode ?? 'failed'}</Badge>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-mono text-[11px] tabular-nums whitespace-nowrap">
                          {formatLatency(request.latencyMs)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span className="font-mono text-[11px] tabular-nums whitespace-nowrap">
                          {formatNumber(request.totalTokens)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
