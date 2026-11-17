import { ProvidersManager } from '@/components/admin/ProvidersManager';
import { AdminSessionPending } from '@/components/admin/AdminSessionPending';
import { SectionTitle } from '@/components/admin/ui';
import { readProviders } from '../_lib/data';
import { resolveAdminState } from '../_lib/auth';

export const dynamic = 'force-dynamic';

/**
 * Provider management.
 *
 * The table is read from the database on the server so it always shows the
 * stored state. Adding, editing, toggling and deleting go through the admin
 * API from the browser, which checks the operator's role on every call.
 */
export default async function AdminProvidersPage() {
  // The read happens only after the role check, so an unauthenticated
  // visitor never receives the registry.
  const state = await resolveAdminState();
  if (state.kind !== 'admin') return <AdminSessionPending />;

  const providers = await readProviders();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-medium tracking-[-0.02em]">
          Providers
        </h1>
        <p className="text-sm mt-1.5" style={{ color: 'var(--text-secondary)' }}>
          The backends the gateway routes to. Lower priority numbers are tried first.
        </p>
      </div>

      <section>
        <SectionTitle hint="API keys are write only. The dashboard never receives a stored key.">
          Provider registry
        </SectionTitle>
        <ProvidersManager providers={providers} />
      </section>
    </div>
  );
}
