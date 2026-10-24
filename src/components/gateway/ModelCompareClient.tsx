'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Calculator, Plus, X } from 'lucide-react';
import { VendorMark } from './VendorMark';

export interface CompareModelOption {
  slug: string;
  name: string;
  vendor: string;
  group: string;
  tier: string;
  capabilities: string[];
  contextWindow: number;
  maxOutputTokens: number;
  inputPricePerMillion: number;
  outputPricePerMillion: number;
  isFree: boolean;
}

function formatPrice(val: number): string {
  if (val <= 0) return 'Free';
  if (val < 0.01) return `$${val.toFixed(4)}`;
  return `$${val.toFixed(2)}`;
}

function formatContext(val: number): string {
  if (val >= 1_000_000) return `${Number((val / 1_000_000).toFixed(1))}M`;
  if (val >= 1_000) return `${Math.round(val / 1_000)}K`;
  return String(val);
}

export function ModelCompareClient({
  allModels,
  initialSlugs,
}: {
  allModels: CompareModelOption[];
  initialSlugs: string[];
}) {
  const [selectedSlugs, setSelectedSlugs] = useState<string[]>(() => {
    if (initialSlugs.length > 0) return initialSlugs.slice(0, 3);
    const defaults = allModels.slice(0, 2).map((m) => m.slug);
    return defaults;
  });

  const [inputTokens, setInputTokens] = useState<number>(50000);
  const [outputTokens, setOutputTokens] = useState<number>(10000);

  const selectedModels = useMemo(() => {
    return selectedSlugs
      .map((slug) => allModels.find((m) => m.slug === slug))
      .filter((m): m is CompareModelOption => Boolean(m));
  }, [selectedSlugs, allModels]);

  const addSlot = () => {
    if (selectedSlugs.length >= 3) return;
    const next = allModels.find((m) => !selectedSlugs.includes(m.slug));
    if (next) {
      setSelectedSlugs((prev) => [...prev, next.slug]);
    }
  };

  const removeSlot = (index: number) => {
    setSelectedSlugs((prev) => prev.filter((_, i) => i !== index));
  };

  const changeModel = (index: number, newSlug: string) => {
    setSelectedSlugs((prev) => {
      const copy = [...prev];
      copy[index] = newSlug;
      return copy;
    });
  };

  return (
    <div className="space-y-10">
      {/* Selector row */}
      <div className="flex flex-wrap items-center gap-3">
        {selectedSlugs.map((slug, i) => (
          <div key={i} className="flex items-center gap-1.5 p-1 rounded-xl border" style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}>
            <select
              value={slug}
              onChange={(e) => changeModel(i, e.target.value)}
              className="bg-transparent text-xs font-medium px-2 py-1 outline-none cursor-pointer"
              style={{ color: 'var(--text-primary)' }}
            >
              {allModels.map((m) => (
                <option key={m.slug} value={m.slug} className="bg-[var(--bg-surface)] text-[var(--text-primary)]">
                  {m.name} ({m.vendor})
                </option>
              ))}
            </select>
            {selectedSlugs.length > 1 && (
              <button
                type="button"
                onClick={() => removeSlot(i)}
                className="p-1 rounded hover:bg-[var(--accent-subtle)] transition-colors"
                style={{ color: 'var(--text-muted)' }}
                aria-label="Remove model"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        ))}

        {selectedSlugs.length < 3 && (
          <button
            type="button"
            onClick={addSlot}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-dashed text-xs font-medium transition-colors hover:bg-[var(--accent-subtle)]"
            style={{ borderColor: 'var(--border-color)', color: 'var(--text-secondary)' }}
          >
            <Plus className="w-3.5 h-3.5" />
            Add model to compare
          </button>
        )}
      </div>

      {/* Comparison Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {selectedModels.map((model) => {
          const costInput = (inputTokens / 1_000_000) * model.inputPricePerMillion;
          const costOutput = (outputTokens / 1_000_000) * model.outputPricePerMillion;
          const totalCost = costInput + costOutput;

          return (
            <div
              key={model.slug}
              className="rounded-2xl border p-5 flex flex-col justify-between"
              style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
            >
              <div>
                <div className="flex items-start gap-3 mb-4">
                  <VendorMark vendor={model.vendor} size={32} />
                  <div className="min-w-0 flex-1">
                    <h3 className="font-semibold text-base truncate">{model.name}</h3>
                    <div className="font-mono text-[11px] truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                      {model.vendor} · {model.group}
                    </div>
                  </div>
                </div>

                <dl className="space-y-3 text-xs divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                  <div className="flex justify-between py-2">
                    <dt style={{ color: 'var(--text-muted)' }}>Context Window</dt>
                    <dd className="font-mono tabular-nums">{formatContext(model.contextWindow)}</dd>
                  </div>
                  <div className="flex justify-between py-2">
                    <dt style={{ color: 'var(--text-muted)' }}>Max Output</dt>
                    <dd className="font-mono tabular-nums">{formatContext(model.maxOutputTokens)}</dd>
                  </div>
                  <div className="flex justify-between py-2">
                    <dt style={{ color: 'var(--text-muted)' }}>Input Price / M</dt>
                    <dd className="font-mono tabular-nums">{formatPrice(model.inputPricePerMillion)}</dd>
                  </div>
                  <div className="flex justify-between py-2">
                    <dt style={{ color: 'var(--text-muted)' }}>Output Price / M</dt>
                    <dd className="font-mono tabular-nums">{formatPrice(model.outputPricePerMillion)}</dd>
                  </div>
                  <div className="flex justify-between py-2">
                    <dt style={{ color: 'var(--text-muted)' }}>Speed / Tier</dt>
                    <dd className="font-mono uppercase">{model.tier}</dd>
                  </div>
                  <div className="py-2">
                    <dt className="mb-1.5" style={{ color: 'var(--text-muted)' }}>Capabilities</dt>
                    <dd className="flex flex-wrap gap-1">
                      {model.capabilities.map((cap) => (
                        <span key={cap} className="px-1.5 py-0.5 rounded border text-[10px] font-mono" style={{ borderColor: 'var(--border-color)', color: 'var(--text-secondary)' }}>
                          {cap}
                        </span>
                      ))}
                    </dd>
                  </div>
                </dl>
              </div>

              {/* Calculator output per model */}
              <div className="mt-6 pt-4 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                <div className="text-[11px] font-mono uppercase tracking-wider mb-1" style={{ color: 'var(--text-muted)' }}>
                  Estimated query cost
                </div>
                <div className="text-xl font-bold font-mono" style={{ color: model.isFree ? 'var(--accent)' : 'var(--text-primary)' }}>
                  {model.isFree ? 'Free' : `$${totalCost.toFixed(5)}`}
                </div>
                <div className="mt-4 flex gap-2">
                  <Link
                    href={`/playground?model=${model.slug}`}
                    className="flex-1 text-center py-2 rounded-xl text-xs font-medium transition-colors hover:brightness-110"
                    style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                  >
                    Open in Playground
                  </Link>
                  <Link
                    href={`/models/${model.slug}`}
                    className="px-3 py-2 rounded-xl border text-xs font-medium transition-colors hover:bg-[var(--accent-subtle)]"
                    style={{ borderColor: 'var(--border-color)', color: 'var(--text-secondary)' }}
                  >
                    Details
                  </Link>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Cost Simulator */}
      <section
        className="rounded-2xl border p-6"
        style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
      >
        <div className="flex items-center gap-2 mb-4">
          <Calculator className="w-4 h-4" style={{ color: 'var(--accent)' }} />
          <h2 className="font-display font-semibold text-base">Cost Simulator</h2>
        </div>
        <p className="text-xs mb-6" style={{ color: 'var(--text-secondary)' }}>
          Enter prompt and completion token sizes to calculate costs across chosen models.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div>
            <label className="block text-xs font-medium mb-2" style={{ color: 'var(--text-primary)' }}>
              Input tokens (prompt): <span className="font-mono tabular-nums">{inputTokens.toLocaleString('en-US')}</span>
            </label>
            <input
              type="range"
              min={1000}
              max={500000}
              step={5000}
              value={inputTokens}
              onChange={(e) => setInputTokens(Number(e.target.value))}
              className="w-full accent-[var(--accent)]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-2" style={{ color: 'var(--text-primary)' }}>
              Output tokens (completion): <span className="font-mono tabular-nums">{outputTokens.toLocaleString('en-US')}</span>
            </label>
            <input
              type="range"
              min={500}
              max={64000}
              step={1000}
              value={outputTokens}
              onChange={(e) => setOutputTokens(Number(e.target.value))}
              className="w-full accent-[var(--accent)]"
            />
          </div>
        </div>
      </section>
    </div>
  );
}
