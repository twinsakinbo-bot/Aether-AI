import { ModelsManager } from '@/components/admin/ModelsManager';
import { AdminSessionPending } from '@/components/admin/AdminSessionPending';
import { SectionTitle } from '@/components/admin/ui';
import { readModels, readProviderOptions } from '../_lib/data';
import { resolveAdminState } from '../_lib/auth';

export const dynamic = 'force-dynamic';

/**
 * Catalogue management.
 *
 * The published catalogue is what users see and what the gateway serves, so
 * every row can be renamed, re-tiered, repriced, taken out of rotation or
 * removed without touching the providers behind it.
 */
export default async function AdminModelsPage() {
  // The catalogue is only read after the role check.
  const state = await resolveAdminState();
  if (state.kind !== 'admin') return <AdminSessionPending />;

  const [models, providers] = await Promise.all([readModels(), readProviderOptions()]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-medium tracking-[-0.02em]">
          Models
        </h1>
        <p className="text-sm mt-1.5" style={{ color: 'var(--text-secondary)' }}>
          The catalogue the gateway serves. Each model is published under an id you own.
        </p>
      </div>

      <section>
        <SectionTitle hint="Disable a model to take it out of rotation without deleting it.">
          Catalogue
        </SectionTitle>
        <ModelsManager models={models} providers={providers} />
      </section>
    </div>
  );
}
