import { Suspense } from 'react';
import type { Metadata } from 'next';
import { AppShell } from '@/components/app/AppShell';
import { CodingWorkspace } from '@/components/workspace/CodingWorkspace';
import { listCatalog } from '@/lib/gateway/catalog';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Code Workspace',
  description:
    'Multi-file browser IDE and AI coding workspace powered by every live language model on the Aether gateway.',
};

/**
 * The Aether Coding Workspace (`/code`).
 *
 * Loads live published models from the gateway catalogue and pairs a
 * multi-file code editor + sandboxed preview with an AI assistant that
 * can propose diff-reviewed edits across workspace files.
 */
export default async function CodeWorkspacePage() {
  let catalog: Awaited<ReturnType<typeof listCatalog>> = [];
  let catalogOnline = false;
  try {
    catalog = await listCatalog();
    catalogOnline = true;
  } catch {
    // Workspace remains usable with editor, sandboxed preview, and auto routing if DB is unreachable.
  }

  const allModels = catalog.map((model) => ({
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

  const chatModels = allModels.filter((m) => {
    const kind = (m.kind || 'chat').toLowerCase();
    return kind === 'chat' || kind === 'other';
  });

  return (
    <AppShell models={allModels} fill>
      <Suspense
        fallback={
          <div
            className="flex-1 flex items-center justify-center text-sm"
            style={{ color: 'var(--text-muted)' }}
          >
            Loading code workspace
          </div>
        }
      >
        <CodingWorkspace
          initialModels={chatModels}
          catalogOnline={catalogOnline}
        />
      </Suspense>
    </AppShell>
  );
}
