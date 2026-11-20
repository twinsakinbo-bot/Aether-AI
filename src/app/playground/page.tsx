import { Suspense } from 'react';
import { AppShell } from '@/components/app/AppShell';
import { PlaygroundClient } from '@/components/gateway/PlaygroundClient';
import { listCatalog } from '@/lib/gateway/catalog';

export const dynamic = 'force-dynamic';

/**
 * The playground.
 *
 * A place to send a prompt at any published model and read the raw response,
 * including which backend served it.
 */
export default async function PlaygroundPage() {
  let models: Awaited<ReturnType<typeof listCatalog>> = [];
  try {
    models = await listCatalog();
  } catch {
    // Studio remains usable with built-in auto routing if catalog DB is unavailable.
  }

  const options = models.map((model) => ({
    slug: model.slug,
    displayName: model.displayName,
    description: model.description,
    tier: model.tier,
    isFree: model.isFree,
    contextWindow: model.contextWindow,
    maxOutputTokens: model.maxOutputTokens,
    inputPricePerMillion: model.inputPricePerMillion,
    outputPricePerMillion: model.outputPricePerMillion,
    capabilities: (model.capabilities || '').split(',').filter(Boolean),
    // The kind decides which tab the model belongs to. A chat tab that lists
    // an image model is a tab that offers a request the gateway will refuse.
    kind: model.kind,
    vendor: model.vendor,
  }));

  const searchableModels = models.map((model) => ({
    slug: model.slug,
    displayName: model.displayName,
    vendor: model.vendor || 'Aether',
    group: model.group || 'General',
    isFree: model.isFree,
  }));

  return (
    <AppShell fill models={searchableModels}>
      <Suspense
        fallback={
          <div className="text-sm p-8" style={{ color: 'var(--text-muted)' }}>
            Loading the playground.
          </div>
        }
      >
        <PlaygroundClient models={options} />
      </Suspense>
    </AppShell>
  );
}
