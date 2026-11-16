import { listCatalog } from '@/lib/gateway/catalog';
import { getModelStats } from '@/lib/gateway/stats';
import { GatewayShell } from '@/components/site/GatewayShell';
import { ModelSquare, type ModelCardData } from '@/components/gateway/ModelSquare';

export const dynamic = 'force-dynamic';

/**
 * The model catalogue.
 *
 * A few hundred models, grouped by family and by vendor, with the price and
 * the live behaviour of each one. The gateway's backends are not shown. A
 * caller picks a model, not a supplier, and a catalogue that names the
 * suppliers is a catalogue that tells a competitor where to buy.
 */
export default async function ModelsPage() {
  let catalogue: Awaited<ReturnType<typeof listCatalog>> = [];
  let stats: Awaited<ReturnType<typeof getModelStats>> = new Map();
  try {
    [catalogue, stats] = await Promise.all([listCatalog(), getModelStats()]);
  } catch {
    // Graceful degradation when catalog storage is temporarily unreachable.
  }

  const models: ModelCardData[] = catalogue.map((model) => {
    const stat = stats.get(model.slug);
    return {
      slug: model.slug,
      name: model.displayName,
      description: model.description,
      vendor: model.vendor || 'Unknown',
      group: model.group || 'Other',
      tier: model.tier,
      capabilities: (model.capabilities || '').split(',').filter(Boolean),
      contextWindow: model.contextWindow,
      inputPricePerMillion: model.inputPricePerMillion,
      outputPricePerMillion: model.outputPricePerMillion,
      isFree: model.isFree,
      latencyMs: stat?.latencyMs ?? null,
      successRate: stat?.successRate ?? null,
      samples: stat?.samples ?? 0,
    };
  });

  const free = models.filter((m) => m.isFree).length;

  return (
    <GatewayShell width="full">
      <div className="pt-12 sm:pt-16 pb-20 sm:pb-24">
        <div className="max-w-2xl mb-10">
          <p
            className="text-[11px] font-mono uppercase tracking-wider mb-3"
            style={{ color: 'var(--accent)' }}
          >
            Model catalogue
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight mb-4">
            Every model, one list
          </h1>
          <p className="text-[15px] sm:text-base leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            Pulled live from the model providers and collapsed so a model offered by
            more than one of them appears once, under an id we own. Each one is published under an id we
            own, so the id in your code stays valid even when the backend behind it
            changes.
          </p>
          <p className="text-[12px] mt-4 font-mono" style={{ color: 'var(--text-muted)' }}>
            {models.length} models · {free} free · 10M sign-up tokens + 1M / day
          </p>
        </div>

        <ModelSquare models={models} />
      </div>
    </GatewayShell>
  );
}
