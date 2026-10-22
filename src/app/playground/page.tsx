import { Suspense } from 'react';
import { GatewayShell } from '@/components/site/GatewayShell';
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
  const models = await listCatalog();

  const options = models.map((model) => ({
    slug: model.slug,
    displayName: model.displayName,
    tier: model.tier,
    isFree: model.isFree,
  }));

  return (
    <GatewayShell>
      <div className="py-12 sm:py-16">
        <div className="max-w-2xl mb-8">
          <p
            className="text-[11px] font-mono uppercase tracking-wider mb-3"
            style={{ color: 'var(--accent)' }}
          >
            Playground
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight mb-3">
            Send a prompt, read the response
          </h1>
          <p className="text-sm sm:text-base leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            Same routing, same failover, same metering as the public endpoint. The
            backend that served the request is shown underneath the output.
          </p>
        </div>

        <Suspense
          fallback={
            <div className="text-sm" style={{ color: 'var(--text-muted)' }}>
              Loading the playground.
            </div>
          }
        >
          <PlaygroundClient models={options} />
        </Suspense>
      </div>
    </GatewayShell>
  );
}
