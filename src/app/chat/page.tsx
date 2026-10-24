import { Suspense } from 'react';
import type { Metadata } from 'next';
import { AppShell } from '@/components/app/AppShell';
import { PlaygroundClient } from '@/components/gateway/PlaygroundClient';
import { listCatalog } from '@/lib/gateway/catalog';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Chat',
  description: 'Chat directly with any published language model on the gateway.',
};

/**
 * Full-screen chat workspace.
 *
 * Provides persistent multi-turn conversations, prompt presets, and live token
 * accounting against the user's plan.
 */
export default async function ChatPage() {
  const models = await listCatalog();

  const options = models.map((model) => ({
    slug: model.slug,
    displayName: model.displayName,
    vendor: model.vendor || 'Unknown',
    group: model.group || 'Other',
    tier: model.tier,
    isFree: model.isFree,
  }));

  return (
    <AppShell models={options}>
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
        <PlaygroundClient models={options} />
      </Suspense>
    </AppShell>
  );
}
