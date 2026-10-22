import Link from 'next/link';
import { ArrowRight, Cpu, Search, Sparkles, Zap, Brain, Eye } from 'lucide-react';
import { GatewayShell } from '@/components/site/GatewayShell';
import { listCatalog } from '@/lib/gateway/catalog';

export const dynamic = 'force-dynamic';

/**
 * The published model catalogue.
 *
 * The list is read from the database, which is refreshed from the providers'
 * own live catalogues. The same model offered by two providers appears once,
 * so what the user sees is a list of distinct models rather than a list of
 * provider listings.
 */

const TIER_META: Record<string, { label: string; icon: typeof Zap; tone: string }> = {
  fast: { label: 'Fast', icon: Zap, tone: 'var(--accent)' },
  balanced: { label: 'Balanced', icon: Cpu, tone: 'var(--accent)' },
  quality: { label: 'Quality', icon: Sparkles, tone: 'var(--accent)' },
  vision: { label: 'Vision', icon: Eye, tone: 'var(--accent)' },
  reasoning: { label: 'Reasoning', icon: Brain, tone: 'var(--accent)' },
};

function price(value: number): string {
  if (value <= 0) return 'Free';
  if (value < 0.01) return `$${value.toFixed(4)}`;
  return `$${value.toFixed(2)}`;
}

function formatTokens(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(value % 1_000_000 === 0 ? 0 : 1)}M`;
  if (value >= 1_000) return `${Math.round(value / 1_000)}K`;
  return String(value);
}

export default async function ModelsPage() {
  const models = await listCatalog();

  const free = models.filter((m) => m.isFree);
  const paid = models.filter((m) => !m.isFree);
  const providers = new Set(models.map((m) => m.provider.name));

  return (
    <GatewayShell>
      <div className="py-16 sm:py-20">
        {/* ------------------------------------------------------ heading */}
        <div className="max-w-3xl mb-12">
          <p
            className="text-[11px] font-mono uppercase tracking-wider mb-3"
            style={{ color: 'var(--accent)' }}
          >
            Model catalogue
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight mb-4">
            Every model, one list
          </h1>
          <p className="text-sm sm:text-base leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            Pulled live from the providers behind the gateway and collapsed so a model
            offered by two backends shows up once. Each one is published under an id
            we own, so the id in your code stays valid even when the backend behind it
            changes.
          </p>

          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-4 mt-8">
            {[
              { k: 'Models', v: String(models.length) },
              { k: 'Free to use', v: String(free.length) },
              { k: 'Backends', v: String(providers.size) },
              { k: 'Your quota', v: '1M' },
            ].map((f) => (
              <div key={f.k}>
                <dt
                  className="text-[10px] font-mono uppercase tracking-wider mb-1 truncate"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {f.k}
                </dt>
                <dd className="font-display text-lg font-semibold tabular-nums">{f.v}</dd>
              </div>
            ))}
          </dl>
        </div>

        {/* ------------------------------------------------------- filters */}
        <div className="flex flex-wrap items-center gap-2 mb-8">
          <span
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-mono rounded-md border"
            style={{ borderColor: 'var(--border-color)', color: 'var(--text-muted)' }}
          >
            <Search className="w-3 h-3" aria-hidden="true" />
            {models.length} published
          </span>
          {['fast', 'balanced', 'quality', 'vision', 'reasoning']
            .filter((tier) => models.some((m) => m.tier === tier))
            .map((tier) => (
              <span
                key={tier}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-mono rounded-md border"
                style={{ borderColor: 'var(--border-color)', color: 'var(--text-muted)' }}
              >
                {tier}
              </span>
            ))}
        </div>

        {/* -------------------------------------------------------- empty */}
        {models.length === 0 ? (
          <div
            className="rounded-2xl border p-10 text-center"
            style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
          >
            <Cpu className="w-8 h-8 mx-auto mb-4" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
            <h2 className="font-display text-lg font-semibold mb-2">No models published yet</h2>
            <p className="text-sm max-w-md mx-auto" style={{ color: 'var(--text-secondary)' }}>
              The catalogue fills itself once a provider is connected. An operator adds a
              provider in the admin dashboard and the live list is pulled from it.
            </p>
          </div>
        ) : (
          <>
            {/* ------------------------------------------------- free tier */}
            {free.length > 0 && (
              <section className="mb-14">
                <h2 className="text-xs font-medium uppercase tracking-wider mb-4" style={{ color: 'var(--text-muted)' }}>
                  Free models
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {free.map((model) => (
                    <ModelCard key={model.id} model={model} />
                  ))}
                </div>
              </section>
            )}

            {/* ------------------------------------------------ paid tier */}
            {paid.length > 0 && (
              <section>
                <h2 className="text-xs font-medium uppercase tracking-wider mb-4" style={{ color: 'var(--text-muted)' }}>
                  Metered models
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {paid.map((model) => (
                    <ModelCard key={model.id} model={model} />
                  ))}
                </div>
              </section>
            )}
          </>
        )}

        {/* --------------------------------------------------------- cta */}
        <div
          className="mt-16 rounded-2xl border p-8 sm:p-10 flex flex-col sm:flex-row sm:items-center gap-6"
          style={{
            borderColor: 'color-mix(in srgb, var(--accent) 22%, var(--border-color))',
            background: 'linear-gradient(160deg, var(--accent-subtle), transparent 62%)',
          }}
        >
          <div className="flex-1">
            <h2 className="font-display text-xl font-semibold tracking-tight mb-2">
              Not sure which one to pick?
            </h2>
            <p className="text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              Send <code className="font-mono text-[13px]">"auto"</code> as the model and the
              gateway picks from the catalogue based on what the request contains.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/playground"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 hover:brightness-110"
              style={{
                background: 'var(--accent)',
                color: 'var(--accent-contrast)',
                boxShadow: '0 8px 24px -8px rgba(0, 102, 255, 0.7)',
              }}
            >
              Try it in the playground
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
            <Link
              href="/docs"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-medium transition-all duration-200"
              style={{ borderColor: 'var(--border-color)', color: 'var(--text-primary)' }}
            >
              Read the docs
            </Link>
          </div>
        </div>
      </div>
    </GatewayShell>
  );
}

function ModelCard({
  model,
}: {
  model: {
    slug: string;
    displayName: string;
    description: string | null;
    tier: string;
    capabilities: string | null;
    contextWindow: number;
    inputPricePerMillion: number;
    outputPricePerMillion: number;
    isFree: boolean;
    provider: { displayName: string };
  };
}) {
  const tierMeta = TIER_META[model.tier] ?? TIER_META.balanced;
  const TierIcon = tierMeta.icon;
  const capabilities = (model.capabilities || '').split(',').filter(Boolean);

  return (
    <Link
      href={`/models/${model.slug}`}
      className="aether-card p-5 flex flex-col group"
    >
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="min-w-0">
          <h3 className="font-display text-[15px] font-semibold mb-1 truncate">{model.displayName}</h3>
          <p className="text-[11px] font-mono truncate" style={{ color: 'var(--text-muted)' }}>
            {model.slug}
          </p>
        </div>
        <span
          className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono"
          style={{ background: 'var(--accent-subtle)', color: 'var(--accent)' }}
        >
          <TierIcon className="w-3 h-3" aria-hidden="true" />
          {tierMeta.label}
        </span>
      </div>

      {model.description && (
        <p
          className="text-[13px] leading-relaxed mb-4 line-clamp-2"
          style={{ color: 'var(--text-secondary)' }}
        >
          {model.description}
        </p>
      )}

      <dl className="mt-auto grid grid-cols-2 gap-x-3 gap-y-2 text-[11px]">
        <div className="min-w-0">
          <dt className="font-mono uppercase tracking-wider mb-0.5" style={{ color: 'var(--text-muted)' }}>
            Context
          </dt>
          <dd className="tabular-nums">{formatTokens(model.contextWindow)}</dd>
        </div>
        <div className="min-w-0">
          <dt className="font-mono uppercase tracking-wider mb-0.5" style={{ color: 'var(--text-muted)' }}>
            Price / M
          </dt>
          <dd className="tabular-nums">
            {model.isFree ? 'Free' : `${price(model.inputPricePerMillion)} / ${price(model.outputPricePerMillion)}`}
          </dd>
        </div>
        <div className="col-span-2 min-w-0">
          <dt className="font-mono uppercase tracking-wider mb-0.5" style={{ color: 'var(--text-muted)' }}>
            Backend
          </dt>
          <dd className="truncate">{model.provider.displayName}</dd>
        </div>
      </dl>

      {capabilities.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mt-4 pt-4" style={{ borderTop: '1px solid var(--border-subtle)' }}>
          {capabilities.map((cap) => (
            <span
              key={cap}
              className="text-[10px] font-mono px-1.5 py-0.5 rounded border"
              style={{ color: 'var(--text-muted)', borderColor: 'var(--border-color)' }}
            >
              {cap}
            </span>
          ))}
        </div>
      )}
    </Link>
  );
}
