import { Suspense } from 'react';
import type { Metadata } from 'next';
import { AppShell } from '@/components/app/AppShell';
import { PlaygroundClient } from '@/components/gateway/PlaygroundClient';
import { listCatalog } from '@/lib/gateway/catalog';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'AI Chat',
  description: 'Chat directly with any published language model on the Aether gateway.',
};

export default async function ChatPage() {
  let models: Awaited<ReturnType<typeof listCatalog>> = [];
  try {
    models = await listCatalog();
  } catch {
    // Chat remains usable with built-in auto routing if catalog DB is unavailable.
  }

  const options = models.map((model) => ({
    slug: model.slug,
    displayName: model.displayName,
    description: model.description,
    vendor: model.vendor || 'Unknown',
    group: model.group || 'Other',
    tier: model.tier,
    isFree: model.isFree,
    contextWindow: model.contextWindow,
    maxOutputTokens: model.maxOutputTokens,
    inputPricePerMillion: model.inputPricePerMillion,
    outputPricePerMillion: model.outputPricePerMillion,
    capabilities: (model.capabilities || '').split(',').filter(Boolean),
    kind: model.kind,
  }));

  return (
    <AppShell models={options} fill>
      <Suspense
        fallback={
          <div
            className="flex-1 flex items-center justify-center text-sm"
            style={{ color: 'var(--text-muted)' }}
          >
            Loading chat...
          </div>
        }
      >
        <PlaygroundClient models={options} mode="chat" />
      </Suspense>
    </AppShell>
  );
}
