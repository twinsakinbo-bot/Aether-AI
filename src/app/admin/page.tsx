import Link from 'next/link';
import { ArrowRight, Plus } from 'lucide-react';
import { AdminSessionPending } from '@/components/admin/AdminSessionPending';
import { readOverview, readProviders } from './_lib/data';
import { resolveAdminState } from './_lib/auth';
import {
  Badge,
  SectionTitle,
  StatCard,
  formatCompact,
  formatNumber,
  formatTimestamp,
} from '@/components/admin/ui';

export const dynamic = 'force-dynamic';

/**
 * The operator overview.
 *
 * Everything here is admin-wide, so it is read from the database directly.
 * The counts answer the three questions that matter: is the gateway pointing
 * at anything, is the catalogue published, and how much traffic has it taken.
 */
export default async function AdminOverviewPage() {
  // The role is checked before anything is read. An operator who is not
  // signed in gets the session placeholder, never the numbers.
  const state = await resolveAdminState();
  if (state.kind !== 'admin') return <AdminSessionPending />;

  const [overview, providers] = await Promise.all([readOverview(), readProviders()]);

  const stats = [
    {
      label: 'Providers enabled',
      value: `${overview.providersEnabled}`,
      hint: `${overview.providersTotal} in the registry`,
    },
    {
      label: 'Models published',
      value: `${overview.modelsPublished}`,
      hint: `${overview.modelsTotal} in the catalogue`,
    },
    {
      label: 'Auto selectable',
      value: `${overview.modelsAutoSelectable}`,
      hint: 'Eligible when the model is auto',
    },
    {
      label: 'Requests this month',
      value: formatNumber(overview.requestsThisMonth),
      hint: 'Since the first of the month',
    },
    {
      label: 'Tokens this month',
      value: formatCompact(overview.tokensThisMonth),
      hint: 'Across every provider',
    },
  ];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight">
          Overview
        </h1>
        <p className="text-sm mt-1.5" style={{ color: 'var(--text-secondary)' }}>
          The state of the gateway right now.
        </p>
      </div>

      <div
        className="rounded-2xl border p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
        style={{
          background: 'linear-gradient(160deg, var(--accent-subtle), transparent 62%)',
          borderColor: 'color-mix(in srgb, var(--accent) 22%, var(--border-color))',
        }}
      >
        <div className="min-w-0">
          <h2 className="font-display text-lg font-semibold tracking-tight">Connect a provider</h2>
          <p className="text-sm mt-1 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            Add a provider with its API key, then sync the live model list from it.
          </p>
        </div>
        <Link
          href="/admin/providers"
          className="inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition-all duration-200 hover:brightness-110 shrink-0"
          style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          Add provider
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </Link>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {stats.map((stat, idx) => (
          <StatCard
            key={stat.label}
            label={stat.label}
            value={stat.value}
            hint={stat.hint}
            className={idx === 4 ? 'col-span-2 lg:col-span-1' : ''}
          />
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <section className="xl:col-span-2">
          <SectionTitle
            hint="The providers the gateway can route to, in the order it tries them."
            action={
              <Link
                href="/admin/providers"
                className="text-xs font-medium transition-colors hover:opacity-70"
                style={{ color: 'var(--accent)' }}
              >
                Manage providers
              </Link>
            }
          >
            Provider health
          </SectionTitle>

          {providers.length === 0 ? (
            <div
              className="rounded-2xl border p-6 text-sm"
              style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
            >
              <p style={{ color: 'var(--text-secondary)' }}>
                No providers are registered. Add one to start serving requests.
              </p>
            </div>
          ) : (
            <div
              className="rounded-2xl border overflow-hidden"
              style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
            >
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--border-color)' }}>
                      <th
                        className="text-left font-mono uppercase tracking-wider text-[10px] px-3 sm:px-4 py-3 whitespace-nowrap"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        Provider
                      </th>
                      <th
                        className="text-left font-mono uppercase tracking-wider text-[10px] px-3 sm:px-4 py-3 whitespace-nowrap"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        Models
                      </th>
                      <th
                        className="text-left font-mono uppercase tracking-wider text-[10px] px-3 sm:px-4 py-3 whitespace-nowrap hidden sm:table-cell"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        Priority
                      </th>
                      <th
                        className="text-right sm:text-left font-mono uppercase tracking-wider text-[10px] px-3 sm:px-4 py-3 whitespace-nowrap"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        State
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {providers.map((provider) => (
                      <tr
                        key={provider.id}
                        style={{ borderTop: '1px solid var(--border-subtle)' }}
                        className="align-middle"
                      >
                        <td className="px-3 sm:px-4 py-3 max-w-[160px] sm:max-w-none">
                          <div className="font-medium truncate">{provider.displayName}</div>
                          <div
                            className="font-mono text-[11px] mt-0.5 truncate"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {provider.name}
                          </div>
                        </td>
                        <td className="px-3 sm:px-4 py-3">
                          <span className="font-mono text-[11px] tabular-nums">
                            {provider.modelCount}
                          </span>
                        </td>
                        <td className="px-3 sm:px-4 py-3 hidden sm:table-cell">
                          <span className="font-mono text-[11px] tabular-nums">
                            {provider.priority}
                          </span>
                        </td>
                        <td className="px-3 sm:px-4 py-3 text-right sm:text-left">
                          {provider.isEnabled ? (
                            <Badge tone="success">Enabled</Badge>
                          ) : (
                            <Badge>Disabled</Badge>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>

        <section>
          <SectionTitle hint="The last calls the gateway made to a provider.">
            Recent events
          </SectionTitle>

          {overview.recentEvents.length === 0 ? (
            <div
              className="rounded-2xl border p-6 text-sm"
              style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
            >
              <p style={{ color: 'var(--text-secondary)' }}>
                No provider events recorded yet.
              </p>
            </div>
          ) : (
            <ul
              className="rounded-2xl border divide-y overflow-hidden"
              style={{
                borderColor: 'var(--border-color)',
                background: 'var(--bg-surface)',
              }}
            >
              {overview.recentEvents.map((event) => (
                <li key={event.id} className="px-4 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-medium truncate">
                      {event.providerName ?? event.provider}
                    </span>
                    {event.status === 'SUCCESS' ? (
                      <Badge tone="success">ok</Badge>
                    ) : (
                      <Badge>{event.statusCode ?? 'failed'}</Badge>
                    )}
                  </div>
                  <div
                    className="font-mono text-[11px] mt-1 truncate"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {event.model}
                  </div>
                  <div
                    className="font-mono text-[11px] mt-0.5"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {event.latencyMs} ms · {formatTimestamp(event.createdAt)}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
