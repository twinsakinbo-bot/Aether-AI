'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Brain,
  Check,
  Code2,
  Copy,
  Eye,
  MessageSquare,
  Search,
  Sparkles,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { VendorMark } from './VendorMark';
import type { PlaygroundModel } from './PlaygroundClient';

function formatContextBadge(tokens?: number): string {
  if (!tokens || tokens <= 0) return '128K';
  if (tokens >= 1_000_000) return `${Number((tokens / 1_000_000).toFixed(1))}M`;
  return `${Math.round(tokens / 1_000)}K`;
}

function formatPriceShort(price?: number, isFree?: boolean): string {
  if (isFree || !price || price <= 0) return '$0';
  if (price < 0.1) return `$${price.toFixed(3)}`;
  if (Number.isInteger(price)) return `$${price}`;
  return `$${price.toFixed(2).replace(/\.?0+$/, '')}`;
}

const AUTO_MODEL_ENTRY: PlaygroundModel = {
  slug: 'auto',
  displayName: 'Auto (Smart Router)',
  vendor: 'Aether',
  tier: 'balanced',
  isFree: true,
  contextWindow: 200_000,
  maxOutputTokens: 16_384,
  inputPricePerMillion: 0,
  outputPricePerMillion: 0,
  capabilities: ['chat', 'vision', 'reasoning', 'tools'],
  description:
    'Automatically selects the highest-scoring model for your prompt (vision for images, reasoning for complex tasks, and instant multi-provider failover).',
};

export function ModelSelectorModal({
  open,
  models,
  selectedSlug,
  allowAuto = true,
  onSelect,
  onClose,
}: {
  open: boolean;
  models: PlaygroundModel[];
  selectedSlug: string;
  allowAuto?: boolean;
  onSelect: (slug: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [previewSlug, setPreviewSlug] = useState<string>(selectedSlug || 'auto');
  const [copiedId, setCopiedId] = useState(false);

  useEffect(() => {
    if (open) {
      setPreviewSlug(selectedSlug || 'auto');
      setQuery('');
    }
  }, [open, selectedSlug]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const allEntries = useMemo(() => {
    return allowAuto ? [AUTO_MODEL_ENTRY, ...models] : models;
  }, [allowAuto, models]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allEntries;
    return allEntries.filter(
      (m) =>
        m.displayName.toLowerCase().includes(q) ||
        m.slug.toLowerCase().includes(q) ||
        (m.vendor || '').toLowerCase().includes(q) ||
        (m.description || '').toLowerCase().includes(q)
    );
  }, [allEntries, query]);

  const grouped = useMemo(() => {
    const groups = new Map<string, PlaygroundModel[]>();
    for (const m of filtered) {
      const vendor = (m.vendor || 'Other').toUpperCase();
      const list = groups.get(vendor) || [];
      list.push(m);
      groups.set(vendor, list);
    }
    return [...groups.entries()];
  }, [filtered]);

  if (!open) return null;

  const previewModel =
    allEntries.find((m) => m.slug === previewSlug) ||
    allEntries.find((m) => m.slug === selectedSlug) ||
    allEntries[0] ||
    AUTO_MODEL_ENTRY;

  const caps = new Set(previewModel.capabilities || ['chat']);
  const isCurrent = previewModel.slug === selectedSlug;

  const capabilityBadges = [
    ...(caps.has('vision') ? [{ label: 'Vision', icon: Eye }] : []),
    ...(caps.has('reasoning') ? [{ label: 'Reasoning', icon: Brain }] : []),
    { label: 'Coding', icon: Code2 },
    ...(caps.has('tools') ? [{ label: 'Function calling', icon: Wrench }] : []),
    ...((previewModel.contextWindow ?? 0) >= 100_000
      ? [{ label: 'Long context', icon: Sparkles }]
      : []),
    ...(caps.has('chat') ? [{ label: 'Chat', icon: MessageSquare }] : []),
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Select a model"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/75 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Modal Container */}
      <div
        className="relative z-10 w-full max-w-4xl rounded-2xl border shadow-2xl overflow-hidden grid grid-cols-1 md:grid-cols-[330px_1fr] max-h-[88vh]"
        style={{
          borderColor: 'rgba(255, 255, 255, 0.12)',
          background: '#0d0e12',
          color: 'var(--text-primary)',
        }}
      >
        {/* Left Pane: Search & Grouped Model List */}
        <div
          className="flex flex-col border-b md:border-b-0 md:border-r min-h-0 max-h-[42vh] md:max-h-[84vh]"
          style={{ borderColor: 'rgba(255, 255, 255, 0.08)', background: '#0a0b0e' }}
        >
          <div className="p-4 border-b" style={{ borderColor: 'rgba(255, 255, 255, 0.08)' }}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold">Select a model</h2>
                <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  Pick the model that fits your conversation
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-1 rounded-lg transition-colors hover:bg-white/5"
                style={{ color: 'var(--text-muted)' }}
                aria-label="Close model selector"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div
              className="mt-3 flex items-center gap-2 rounded-xl border px-3 py-2"
              style={{
                borderColor: '#42cf8c',
                background: 'rgba(255, 255, 255, 0.03)',
              }}
            >
              <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search models..."
                autoFocus
                className="w-full bg-transparent text-xs outline-none"
                style={{ color: 'var(--text-primary)' }}
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-4">
            {grouped.length === 0 ? (
              <p className="py-8 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                No models match &ldquo;{query}&rdquo;
              </p>
            ) : (
              grouped.map(([vendorName, items]) => (
                <div key={vendorName}>
                  <div
                    className="px-2.5 pb-1.5 text-[10px] font-mono uppercase tracking-wider font-semibold"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {vendorName}
                  </div>
                  <div className="space-y-1">
                    {items.map((item) => {
                      const activePreview = item.slug === previewModel.slug;
                      const isPicked = item.slug === selectedSlug;
                      return (
                        <button
                          key={item.slug}
                          type="button"
                          onMouseEnter={() => setPreviewSlug(item.slug)}
                          onClick={() => {
                            setPreviewSlug(item.slug);
                            onSelect(item.slug);
                            onClose();
                          }}
                          className="w-full flex items-center gap-3 rounded-xl px-2.5 py-2.5 text-left transition-all"
                          style={{
                            background: activePreview
                              ? 'rgba(66, 207, 140, 0.12)'
                              : 'transparent',
                            border: activePreview
                              ? '1px solid rgba(66, 207, 140, 0.4)'
                              : '1px solid transparent',
                          }}
                        >
                          <div
                            className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border"
                            style={{
                              borderColor: 'rgba(255, 255, 255, 0.08)',
                              background: 'rgba(255, 255, 255, 0.03)',
                            }}
                          >
                            {item.slug === 'auto' ? (
                              <Zap className="w-4 h-4" style={{ color: '#42cf8c' }} />
                            ) : (
                              <VendorMark vendor={item.vendor || 'Other'} size={18} />
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span
                                className="text-xs font-semibold truncate"
                                style={{ color: isPicked || activePreview ? '#42cf8c' : 'var(--text-primary)' }}
                              >
                                {item.displayName}
                              </span>
                              {isPicked && (
                                <Check className="w-3.5 h-3.5 shrink-0" style={{ color: '#42cf8c' }} />
                              )}
                            </div>
                            <p className="text-[11px] truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                              {item.description || 'Frontier language model served through the Aether gateway.'}
                            </p>
                          </div>

                          <span
                            className="shrink-0 px-2 py-0.5 rounded-md text-[10px] font-mono border"
                            style={{
                              borderColor: 'rgba(255, 255, 255, 0.08)',
                              background: 'rgba(255, 255, 255, 0.04)',
                              color: 'var(--text-secondary)',
                            }}
                          >
                            {formatContextBadge(item.contextWindow)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Right Pane: Detailed Model Specifications Inspector */}
        <div className="flex flex-col justify-between p-5 sm:p-6 min-h-0 overflow-y-auto">
          <div className="space-y-6">
            {/* Model Header */}
            <div className="flex items-start gap-3.5">
              <div
                className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border"
                style={{
                  borderColor: 'rgba(255, 255, 255, 0.1)',
                  background: 'rgba(255, 255, 255, 0.04)',
                }}
              >
                {previewModel.slug === 'auto' ? (
                  <Zap className="w-5 h-5" style={{ color: '#42cf8c' }} />
                ) : (
                  <VendorMark vendor={previewModel.vendor || 'Other'} size={24} />
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display text-lg sm:text-xl font-semibold">
                    {previewModel.displayName}
                  </h3>
                  <span
                    className="px-2 py-0.5 rounded text-[10px] font-mono uppercase tracking-wider font-semibold"
                    style={{
                      background: 'rgba(245, 158, 11, 0.16)',
                      color: '#fbbf24',
                      border: '1px solid rgba(245, 158, 11, 0.3)',
                    }}
                  >
                    {(previewModel.vendor || 'AETHER').toUpperCase()}
                  </span>
                </div>
                <p className="text-xs sm:text-[13px] leading-relaxed mt-1.5" style={{ color: 'var(--text-secondary)' }}>
                  {previewModel.description ||
                    `${previewModel.displayName} served through the Aether gateway with unified OpenAI & Anthropic wire compatibility.`}
                </p>
              </div>
            </div>

            {/* Capabilities */}
            <div>
              <div
                className="text-[10px] font-mono uppercase tracking-wider font-semibold mb-2.5"
                style={{ color: 'var(--text-muted)' }}
              >
                Capabilities
              </div>
              <div className="flex flex-wrap gap-2">
                {capabilityBadges.map((cap) => {
                  const Icon = cap.icon;
                  return (
                    <span
                      key={cap.label}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs"
                      style={{
                        borderColor: 'rgba(255, 255, 255, 0.08)',
                        background: 'rgba(255, 255, 255, 0.03)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      <Icon className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
                      {cap.label}
                    </span>
                  );
                })}
              </div>
            </div>

            {/* Specifications Grid */}
            <div>
              <div
                className="text-[10px] font-mono uppercase tracking-wider font-semibold mb-2.5"
                style={{ color: 'var(--text-muted)' }}
              >
                Specifications
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div
                  className="rounded-xl border p-3.5"
                  style={{
                    borderColor: 'rgba(255, 255, 255, 0.08)',
                    background: 'rgba(255, 255, 255, 0.025)',
                  }}
                >
                  <div className="text-[10px] font-mono uppercase" style={{ color: 'var(--text-muted)' }}>
                    Context
                  </div>
                  <div className="font-display text-lg sm:text-xl font-semibold mt-1 tabular-nums">
                    {formatContextBadge(previewModel.contextWindow)}
                  </div>
                  <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    tokens
                  </div>
                </div>

                <div
                  className="rounded-xl border p-3.5"
                  style={{
                    borderColor: 'rgba(255, 255, 255, 0.08)',
                    background: 'rgba(255, 255, 255, 0.025)',
                  }}
                >
                  <div className="text-[10px] font-mono uppercase" style={{ color: 'var(--text-muted)' }}>
                    Input
                  </div>
                  <div className="font-display text-lg sm:text-xl font-semibold mt-1 tabular-nums">
                    {formatPriceShort(previewModel.inputPricePerMillion, previewModel.isFree)}
                  </div>
                  <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    {previewModel.isFree ? 'free tier' : 'per 1M tokens'}
                  </div>
                </div>

                <div
                  className="rounded-xl border p-3.5"
                  style={{
                    borderColor: 'rgba(255, 255, 255, 0.08)',
                    background: 'rgba(255, 255, 255, 0.025)',
                  }}
                >
                  <div className="text-[10px] font-mono uppercase" style={{ color: 'var(--text-muted)' }}>
                    Output
                  </div>
                  <div className="font-display text-lg sm:text-xl font-semibold mt-1 tabular-nums">
                    {formatPriceShort(previewModel.outputPricePerMillion, previewModel.isFree)}
                  </div>
                  <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    {previewModel.isFree ? 'free tier' : 'per 1M tokens'}
                  </div>
                </div>
              </div>

              <div
                className="mt-2.5 rounded-xl border px-3.5 py-2 text-xs flex flex-wrap items-center justify-between gap-2"
                style={{
                  borderColor: 'rgba(255, 255, 255, 0.06)',
                  background: 'rgba(255, 255, 255, 0.02)',
                  color: 'var(--text-muted)',
                }}
              >
                <span>
                  Max output:{' '}
                  <strong style={{ color: 'var(--text-primary)' }}>
                    {formatContextBadge(previewModel.maxOutputTokens || 8192)} tokens
                  </strong>
                </span>
                <span>
                  Tier:{' '}
                  <strong className="capitalize" style={{ color: 'var(--text-primary)' }}>
                    {previewModel.tier || 'balanced'}
                  </strong>
                </span>
              </div>
            </div>

            {/* Model ID */}
            <div>
              <div
                className="text-[10px] font-mono uppercase tracking-wider font-semibold mb-1.5"
                style={{ color: 'var(--text-muted)' }}
              >
                Model ID
              </div>
              <div className="flex items-center justify-between gap-2 rounded-xl border px-3 py-2 font-mono text-xs"
                style={{
                  borderColor: 'rgba(255, 255, 255, 0.08)',
                  background: 'rgba(255, 255, 255, 0.02)',
                }}
              >
                <span className="truncate">{previewModel.slug}</span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(previewModel.slug);
                    setCopiedId(true);
                    setTimeout(() => setCopiedId(false), 1500);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] shrink-0"
                  style={{ color: '#42cf8c' }}
                >
                  {copiedId ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedId ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
          </div>

          {/* Modal Footer */}
          <div
            className="mt-6 pt-4 border-t flex items-center justify-between gap-3"
            style={{ borderColor: 'rgba(255, 255, 255, 0.08)' }}
          >
            <div className="flex items-center gap-2 text-xs min-w-0">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ background: isCurrent ? '#42cf8c' : '#fbbf24' }}
              />
              <span className="truncate font-medium">{previewModel.displayName}</span>
              {isCurrent && (
                <span
                  className="px-2 py-0.5 rounded text-[10px] font-semibold"
                  style={{ background: 'rgba(66, 207, 140, 0.16)', color: '#42cf8c' }}
                >
                  In use
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-xl text-xs font-medium transition-colors hover:bg-white/5"
                style={{ color: 'var(--text-secondary)' }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onSelect(previewModel.slug);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold transition-opacity hover:opacity-90"
                style={{ background: '#42cf8c', color: '#06120c' }}
              >
                <span>{isCurrent ? 'Keep using' : 'Use model'}</span>
                <Check className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
