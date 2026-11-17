import { UsageChart } from '@/components/admin/UsageChart';
import { AdminUsageTable } from '@/components/admin/AdminUsageTable';
import { AdminSessionPending } from '@/components/admin/AdminSessionPending';
import {
  SectionTitle,
  StatCard,
  formatCompact,
  formatLatency,
  formatNumber,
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
        <h1 className="font-display text-2xl sm:text-3xl font-medium tracking-[-0.02em]">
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
        <SectionTitle hint="The 50 most recent requests the gateway handled. Click a row for the whole story.">
          Recent requests
        </SectionTitle>

        <AdminUsageTable requests={recent} />
      </section>
    </div>
  );
}
