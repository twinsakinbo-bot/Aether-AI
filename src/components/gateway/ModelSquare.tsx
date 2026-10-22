'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Check, Copy, Search } from 'lucide-react';

/**
 * The model square.
 *
 * A catalogue of several hundred models is a list of names unless something
 * helps you narrow it. The sidebar groups by family, by vendor, and by what
 * the model can do, and the cards show the things a caller decides on: what it
 * costs, what it can do, and how it has been behaving.
 *
 * The filtering runs in the browser. The catalogue is a few hundred rows, and
 * a round trip per filter click would make the page feel slow for no reason.
 *
 * The gateway's backends are not here. A card says which vendor makes the
 * model, which is public knowledge, and never which backend served it.
 */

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

/** A stable colour per vendor, so the grid reads as a set of families. */
function vendorHue(vendor: string): number {
  let hash = 0;
  for (let i = 0; i < vendor.length; i++) {
    hash = (hash * 31 + vendor.charCodeAt(i)) >>> 0;
  }
  return hash % 360;
}

function VendorMark({ vendor }: { vendor: string }) {
  const hue = vendorHue(vendor);
  return (
    <span
      className="shrink-0 w-7 h-7 rounded-lg flex items-center justify-center text-[11px] font-semibold"
      style={{
        background: `hsl(${hue} 62% 22%)`,
        color: `hsl(${hue} 80% 72%)`,
        boxShadow: `inset 0 0 0 1px hsl(${hue} 60% 40% / 0.35)`,
      }}
      aria-hidden="true"
    >
      {vendor.slice(0, 1).toUpperCase()}
    </span>
  );
}

/** Three bars that stand in for a signal strength. */
function StatusBars({ successRate }: { successRate: number | null }) {
  const level = successRate === null ? 0 : successRate > 0.98 ? 3 : successRate > 0.9 ? 2 : 1;
  const color = level === 3 ? '#22c55e' : level === 2 ? '#eab308' : level === 1 ? '#f97316' : 'var(--text-muted)';

  return (
    <span className="inline-flex items-end gap-[2px]" title={successRate === null ? 'No recent calls' : `${Math.round(successRate * 100)}% success`}>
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
      className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] font-medium transition-colors"
      style={{
        background: active ? 'var(--accent-subtle)' : 'var(--bg-surface)',
        border: `1px solid ${active ? 'color-mix(in srgb, var(--accent) 45%, var(--border-color))' : 'var(--border-color)'}`,
        color: active ? 'var(--accent)' : 'var(--text-secondary)',
      }}
    >
      {label}
      <span className="tabular-nums" style={{ color: 'var(--text-muted)' }}>
        {count}
      </span>
    </button>
  );

  return (
    <div className="flex flex-col lg:flex-row gap-8">
      {/* ------------------------------------------------------- filters */}
      <aside className="lg:w-60 lg:shrink-0">
        <div className="lg:sticky lg:top-24 space-y-7">
          <div>
            <label
              className="block text-[10px] font-mono uppercase tracking-wider mb-2"
              style={{ color: 'var(--text-muted)' }}
              htmlFor="model-search"
            >
              Filter
            </label>
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2"
                style={{ color: 'var(--text-muted)' }}
                aria-hidden="true"
              />
              <input
                id="model-search"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Name, family or id"
                className="w-full pl-8 pr-2.5 py-1.5 rounded-lg text-[12px] focus:outline-none transition-colors"
                style={{
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border-color)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>
          </div>

          <FilterGroup
            title="Groups"
            onClear={group ? () => setGroup(null) : undefined}
          >
            {filterButton('All Groups', models.length, !group, () => setGroup(null))}
            {groups.map(([name, count]) =>
              filterButton(name, count, group === name, () => setGroup(group === name ? null : name))
            )}
          </FilterGroup>

          <FilterGroup
            title="All Vendors"
            onClear={vendor ? () => setVendor(null) : undefined}
          >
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
        <p className="text-[11px] font-mono mb-4" style={{ color: 'var(--text-muted)' }}>
          {visible.length} of {models.length} models
        </p>

        {visible.length === 0 ? (
          <div
            className="rounded-2xl border p-10 text-center"
            style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
          >
            <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              No model matches those filters.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
            {visible.map((model) => (
              <article
                key={model.slug}
                className="rounded-2xl border p-4 flex flex-col transition-colors"
                style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
              >
                {/* header */}
                <div className="flex items-start gap-2.5 mb-3">
                  <VendorMark vendor={model.vendor} />
                  <div className="min-w-0 flex-1">
                    <h2 className="text-[13.5px] font-semibold truncate leading-tight">{model.name}</h2>
                    <p className="text-[11px] truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                      {model.vendor} · {model.group}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copy(model.slug)}
                    className="shrink-0 p-1.5 rounded-lg transition-colors"
                    style={{ color: copied === model.slug ? 'var(--accent)' : 'var(--text-muted)' }}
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
                <div className="mb-3">
                  {model.isFree ? (
                    <p className="text-[13px] font-medium" style={{ color: 'var(--accent)' }}>
                      Free
                    </p>
                  ) : (
                    <>
                      <p className="text-[12px]">
                        <span style={{ color: 'var(--text-muted)' }}>Input </span>
                        <span className="font-medium">{formatPrice(model.inputPricePerMillion)}</span>
                        <span style={{ color: 'var(--text-muted)' }}> /M</span>
                      </p>
                      <p className="text-[12px]">
                        <span style={{ color: 'var(--text-muted)' }}>Output </span>
                        <span className="font-medium">{formatPrice(model.outputPricePerMillion)}</span>
                        <span style={{ color: 'var(--text-muted)' }}> /M</span>
                      </p>
                    </>
                  )}
                </div>

                {/* description */}
                <p
                  className="text-[11.5px] leading-relaxed mb-4 line-clamp-2"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {model.description?.trim() || 'No description available.'}
                </p>

                {/* capabilities */}
                <div className="flex flex-wrap gap-1.5 mb-4">
                  <span
                    className="text-[10px] font-mono px-1.5 py-0.5 rounded border"
                    style={{ color: 'var(--text-muted)', borderColor: 'var(--border-color)' }}
                  >
                    {formatContext(model.contextWindow)} context
                  </span>
                  {model.capabilities
                    .filter((capability) => capability !== 'chat')
                    .map((capability) => (
                      <span
                        key={capability}
                        className="text-[10px] font-mono px-1.5 py-0.5 rounded border"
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
                  <div className="flex items-center gap-3 text-[10.5px] font-mono" style={{ color: 'var(--text-muted)' }}>
                    <span>
                      Lat.{' '}
                      {model.latencyMs === null ? '—' : `${model.latencyMs}ms`}
                    </span>
                    <StatusBars successRate={model.successRate} />
                  </div>
                  <Link
                    href={`/models/${model.slug}`}
                    className="inline-flex items-center gap-1 text-[11px] font-medium whitespace-nowrap transition-opacity hover:opacity-70"
                    style={{ color: 'var(--accent)' }}
                  >
                    Details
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
      <div className="flex items-center justify-between mb-2.5">
        <h3 className="text-[10px] font-mono uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
          {title}
        </h3>
        {onClear && (
          <button
            type="button"
            onClick={onClear}
            className="text-[10px] font-mono transition-colors"
            style={{ color: 'var(--text-muted)' }}
          >
            reset
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  );
}
