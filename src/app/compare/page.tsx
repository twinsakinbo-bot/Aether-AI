import type { Metadata } from 'next';
import { GatewayShell } from '@/components/site/GatewayShell';
import { ModelCompareClient, type CompareModelOption } from '@/components/gateway/ModelCompareClient';
import { listCatalog } from '@/lib/gateway/catalog';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Compare Models',
  description: 'Side-by-side comparison of AI models, context windows, pricing, and capabilities.',
};

export default async function ComparePage({
  searchParams,
}: {
  searchParams: Promise<{ models?: string }>;
}) {
  const resolvedParams = await searchParams;
  const initialSlugs = (resolvedParams.models || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const models = await listCatalog();

  const options: CompareModelOption[] = models.map((m) => ({
    slug: m.slug,
    name: m.displayName,
    vendor: m.vendor || 'Unknown',
    group: m.group || 'Other',
    tier: m.tier,
    capabilities: (m.capabilities || '').split(',').filter(Boolean),
    contextWindow: m.contextWindow,
    maxOutputTokens: m.maxOutputTokens,
    inputPricePerMillion: m.inputPricePerMillion,
    outputPricePerMillion: m.outputPricePerMillion,
    isFree: m.isFree,
  }));

  return (
    <GatewayShell width="wide">
      <div className="pt-14 sm:pt-20 pb-24 sm:pb-32">
        <div className="mb-10">
          <p
            className="text-[11px] font-mono uppercase tracking-wider mb-3"
            style={{ color: 'var(--accent)' }}
          >
            Model Analysis
          </p>
          <h1 className="font-display text-[2rem] sm:text-[2.6rem] font-semibold tracking-tight leading-[1.06]">
            Compare Models
          </h1>
          <p className="text-[14px] sm:text-[15px] mt-2 max-w-[60ch]" style={{ color: 'var(--text-secondary)' }}>
            Inspect specifications, token pricing, context limits, and estimated request costs side-by-side.
          </p>
        </div>

        <ModelCompareClient allModels={options} initialSlugs={initialSlugs} />
      </div>
    </GatewayShell>
  );
}
