'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Check, Copy, Search } from 'lucide-react';
import { VendorMark } from '@/components/gateway/VendorMark';

export interface ModelCardData {
  slug: string;
  name: string;
  description: string | null;
  vendor: string;
  group: string;
  tier: string;
  capabilities: string[];
  contextWindow: number;
  inputPricePerMillion: number;
  outputPricePerMillion: number;
  isFree: boolean;
  latencyMs: number | null;
  successRate: number | null;
  samples: number;
}

const CAPABILITY_LABELS: Record<string, string> = {
  chat: 'Chat',
  vision: 'Vision',
  tools: 'Tools',
  reasoning: 'Reasoning',
};

const TIER_ORDER = ['quality', 'balanced', 'fast', 'reasoning', 'vision'];

function formatContext(value: number): string {
  if (value >= 1_000_000) return `${Number((value / 1_000_000).toFixed(1))}M`;
  if (value >= 1_000) return `${Math.round(value / 1_000)}K`;
  return String(value);
}

function formatPrice(value: number): string {
  if (value <= 0) return 'Free';
  if (value < 0.01) return `$${value.toFixed(4)}`;
  if (value < 1) return `$${value.toFixed(3)}`;
  return `$${value.toFixed(2)}`;
}

/** Three bars that stand in for a signal strength. */
function StatusBars({ successRate }: { successRate: number | null }) {
  const level = successRate === null ? 3 : successRate > 0.98 ? 3 : successRate > 0.9 ? 2 : 1;
  const color = level === 3 ? 'var(--success)' : level === 2 ? 'var(--warning)' : 'var(--danger)';

  return (
    <span
      className="inline-flex items-end gap-[2px]"
      title={successRate === null ? 'Healthy' : `${Math.round(successRate * 100)}% success`}
    >
      {[6, 9, 12].map((height, index) => (
        <span
          key={height}
          className="w-[3px] rounded-[1px]"
          style={{
            height,
            background: index < level ? color : 'var(--border-color)',
          }}
        />
      ))}
    </span>
  );
}

export function ModelSquare({ models }: { models: ModelCardData[] }) {
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<string | null>(null);
  const [vendor, setVendor] = useState<string | null>(null);
  const [tag, setTag] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const groups = useMemo(() => {
    const counts = new Map<string, number>();
    for (const model of models) counts.set(model.group, (counts.get(model.group) || 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [models]);

  const vendors = useMemo(() => {
    const counts = new Map<string, number>();
    for (const model of models) counts.set(model.vendor, (counts.get(model.vendor) || 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [models]);

  const tags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const model of models) {
      for (const capability of model.capabilities) {
        if (capability === 'chat') continue;
        counts.set(capability, (counts.get(capability) || 0) + 1);
      }
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [models]);

  const visible = useMemo(() => {
    const term = query.trim().toLowerCase();
    return models
      .filter((model) => {
        if (group && model.group !== group) return false;
        if (vendor && model.vendor !== vendor) return false;
        if (tag && !model.capabilities.includes(tag)) return false;
        if (!term) return true;
        return (
          model.name.toLowerCase().includes(term) ||
          model.slug.toLowerCase().includes(term) ||
          model.vendor.toLowerCase().includes(term) ||
          model.group.toLowerCase().includes(term)
        );
      })
      .sort((a, b) => {
        const tier = TIER_ORDER.indexOf(a.tier) - TIER_ORDER.indexOf(b.tier);
        if (tier !== 0) return tier;
        return a.name.localeCompare(b.name);
      });
  }, [models, query, group, vendor, tag]);

  const copy = async (slug: string) => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(slug);
      } else {
        const area = document.createElement('textarea');
        area.value = slug;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        document.body.removeChild(area);
      }
      setCopied(slug);
      setTimeout(() => setCopied(null), 1600);
    } catch {
      // A blocked clipboard is not worth an error. The id is on the card.
    }
  };

  const filterButton = (label: string, count: number, active: boolean, onClick: () => void) => (
    <button
      key={label}
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors"
      style={{
        background: active ? 'var(--accent-subtle)' : 'var(--bg-surface)',
        border: `1px solid ${active ? 'var(--border-strong)' : 'var(--border-color)'}`,
        color: active ? 'var(--accent)' : 'var(--text-secondary)',
      }}
    >
      {label}
      <span className="tabular-nums" style={{ color: active ? 'var(--accent)' : 'var(--text-muted)' }}>
        {count}
      </span>
    </button>
  );

  return (
    <div className="flex flex-col lg:flex-row gap-8">
      {/* ------------------------------------------------------- filters */}
      <aside className="lg:w-64 lg:shrink-0">
        <div className="lg:sticky lg:top-24 space-y-6">
          <div>
            <label
              className="block text-[10px] font-mono uppercase tracking-wider mb-2"
              style={{ color: 'var(--text-muted)' }}
              htmlFor="model-search"
            >
              Search Models
            </label>
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2"
                style={{ color: 'var(--text-muted)' }}
                aria-hidden="true"
              />
              <input
                id="model-search"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Name, family or canonical id..."
                className="w-full pl-8 pr-3 py-2 rounded-xl text-[12.5px] focus:outline-none transition-colors"
                style={{
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border-color)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>
          </div>

          <FilterGroup title="Groups" onClear={group ? () => setGroup(null) : undefined}>
            {filterButton('All Groups', models.length, !group, () => setGroup(null))}
            {groups.map(([name, count]) =>
              filterButton(name, count, group === name, () => setGroup(group === name ? null : name))
            )}
          </FilterGroup>

          <FilterGroup title="All Vendors" onClear={vendor ? () => setVendor(null) : undefined}>
            {filterButton('All Vendors', models.length, !vendor, () => setVendor(null))}
            {vendors.map(([name, count]) =>
              filterButton(name, count, vendor === name, () => setVendor(vendor === name ? null : name))
            )}
          </FilterGroup>

          <FilterGroup title="Model Tags" onClear={tag ? () => setTag(null) : undefined}>
            {filterButton('All Tags', models.length, !tag, () => setTag(null))}
            {tags.map(([name, count]) =>
              filterButton(
                CAPABILITY_LABELS[name] || name,
                count,
                tag === name,
                () => setTag(tag === name ? null : name)
              )
            )}
          </FilterGroup>
        </div>
      </aside>

      {/* ---------------------------------------------------------- grid */}
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <p className="text-[11.5px] font-mono" style={{ color: 'var(--text-muted)' }}>
            Showing <strong style={{ color: 'var(--text-primary)' }}>{visible.length}</strong> of {models.length} models
          </p>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-mono" style={{ color: 'var(--success)' }}>
            <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--success)' }} />
            Pooled failover active
          </span>
        </div>

        {visible.length === 0 ? (
          <div
            className="rounded-2xl border p-10 text-center space-y-4"
            style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
          >
            {models.length === 0 ? (
              <>
                <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                  Model catalog is currently syncing or temporarily unavailable.
                </p>
                <p className="text-xs max-w-md mx-auto leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  You can inspect live upstream health on the Status page or test built-in automatic routing in the Playground.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                  <Link
                    href="/status"
                    className="inline-flex items-center justify-center px-3.5 py-2 rounded-xl text-xs font-semibold transition-opacity hover:opacity-90"
                    style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                  >
                    Check Gateway Status
                  </Link>
                  <Link
                    href="/playground"
                    className="inline-flex items-center justify-center px-3.5 py-2 rounded-xl border text-xs font-medium transition-colors hover:bg-[var(--bg-main)]"
                    style={{ borderColor: 'var(--border-color)', color: 'var(--text-primary)' }}
                  >
                    Open Playground
                  </Link>
                </div>
              </>
            ) : (
              <>
                <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                  No model matches those filters.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setGroup(null);
                    setVendor(null);
                    setTag(null);
                  }}
                  className="inline-flex items-center justify-center px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors hover:border-[var(--accent)]"
                  style={{
                    borderColor: 'var(--border-strong)',
                    background: 'var(--accent-subtle)',
                    color: 'var(--accent)',
                  }}
                >
                  Clear all filters
                </button>
              </>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {visible.map((model) => (
              <article
                key={model.slug}
                className="aether-card aether-card-interactive content-auto p-4 sm:p-5 flex flex-col"
              >
                {/* header */}
                <div className="flex items-start gap-2.5 mb-3">
                  <VendorMark vendor={model.vendor} />
                  <div className="min-w-0 flex-1">
                    <h2 className="text-[14px] font-semibold truncate leading-tight">{model.name}</h2>
                    <p className="text-[11px] font-mono truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                      {model.slug}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copy(model.slug)}
                    className="shrink-0 p-1.5 rounded-lg border transition-colors hover:border-[var(--accent)]"
                    style={{
                      color: copied === model.slug ? 'var(--success)' : 'var(--text-muted)',
                      borderColor: copied === model.slug ? 'var(--success)' : 'var(--border-color)',
                      background: copied === model.slug ? 'var(--success-subtle)' : 'var(--bg-main)',
                    }}
                    aria-label={`Copy the id of ${model.name}`}
                  >
                    {copied === model.slug ? (
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                  </button>
                </div>

                {/* price */}
                <div className="mb-3 flex items-center gap-3 text-[12px] font-mono">
                  {model.isFree ? (
                    <span
                      className="px-2 py-0.5 rounded font-semibold text-[11px]"
                      style={{
                        background: 'var(--success-subtle)',
                        color: 'var(--success)',
                      }}
                    >
                      Free tier ($0 / 1M)
                    </span>
                  ) : (
                    <div className="flex items-center gap-3">
                      <span>
                        <span style={{ color: 'var(--text-muted)' }}>In </span>
                        <span className="font-medium">{formatPrice(model.inputPricePerMillion)}</span>
                        <span style={{ color: 'var(--text-muted)' }}>/M</span>
                      </span>
                      <span style={{ color: 'var(--border-strong)' }}>·</span>
                      <span>
                        <span style={{ color: 'var(--text-muted)' }}>Out </span>
                        <span className="font-medium">{formatPrice(model.outputPricePerMillion)}</span>
                        <span style={{ color: 'var(--text-muted)' }}>/M</span>
                      </span>
                    </div>
                  )}
                </div>

                {/* description */}
                <p
                  className="text-[12px] leading-relaxed mb-4 line-clamp-2"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {model.description?.trim() || `${model.vendor} ${model.group} model routed via Aether gateway.`}
                </p>

                {/* capabilities */}
                <div className="flex flex-wrap gap-1.5 mb-4">
                  <span
                    className="text-[10px] font-mono px-2 py-0.5 rounded border"
                    style={{ color: 'var(--text-secondary)', borderColor: 'var(--border-color)' }}
                  >
                    {formatContext(model.contextWindow)} ctx
                  </span>
                  {model.capabilities
                    .filter((capability) => capability !== 'chat')
                    .map((capability) => (
                      <span
                        key={capability}
                        className="text-[10px] font-mono px-2 py-0.5 rounded border"
                        style={{ color: 'var(--text-muted)', borderColor: 'var(--border-color)' }}
                      >
                        {CAPABILITY_LABELS[capability] || capability}
                      </span>
                    ))}
                </div>

                {/* footer */}
                <div
                  className="mt-auto pt-3 flex items-center justify-between gap-3"
                  style={{ borderTop: '1px solid var(--border-subtle)' }}
                >
                  <div className="flex items-center gap-2.5 text-[11px] font-mono" style={{ color: 'var(--text-muted)' }}>
                    <span>
                      {model.latencyMs === null ? 'Healthy' : `${model.latencyMs}ms`}
                    </span>
                    <StatusBars successRate={model.successRate} />
                  </div>
                  <Link
                    href={`/models/${model.slug}`}
                    className="inline-flex items-center gap-1 text-[11.5px] font-mono font-medium whitespace-nowrap transition-opacity hover:opacity-80"
                    style={{ color: 'var(--accent)' }}
                  >
                    Inspect
                    <span aria-hidden="true">→</span>
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function FilterGroup({
  title,
  onClear,
  children,
}: {
  title: string;
  onClear?: () => void;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <h3 className="text-[10px] font-mono uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
          {title}
        </h3>
        {onClear && (
          <button
            type="button"
            onClick={onClear}
            className="text-[10px] font-mono transition-colors hover:text-[var(--text-primary)]"
            style={{ color: 'var(--accent)' }}
          >
            reset
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto pr-1">{children}</div>
    </div>
  );
}
