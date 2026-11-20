'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Cpu, Search } from 'lucide-react';
import { VendorMark } from '@/components/gateway/VendorMark';

/**
 * Global command palette model search.
 *
 * Opened via dual keycaps (⌘ K) and searches across published canonical model
 * slugs, makers, and groups.
 */

export interface SearchableModel {
  slug: string;
  displayName: string;
  vendor: string;
  group: string;
  isFree: boolean;
}

const AUTO_SEARCH_OPTION: SearchableModel = {
  slug: 'auto',
  displayName: 'Auto (Smart Router)',
  vendor: 'Aether',
  group: 'Smart routing & failover',
  isFree: true,
};

interface ModelsApiItem {
  id: string;
  aether?: {
    name?: string;
    vendor?: string;
    group?: string;
    free?: boolean;
  };
}

export function ModelSearch({ models: initialModels = [] }: { models?: SearchableModel[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [fetchedModels, setFetchedModels] = useState<SearchableModel[]>([]);
  const [loading, setLoading] = useState(false);
  const fetchedOnceRef = useRef(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'k' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setOpen((value) => !value);
      }
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    const id = window.setTimeout(() => inputRef.current?.focus(), 0);

    let cancelled = false;
    let succeeded = false;
    if (initialModels.length === 0 && !fetchedOnceRef.current) {
      fetchedOnceRef.current = true;
      setLoading(true);
      fetch('/api/v1/models')
        .then((res) => (res.ok ? res.json() : null))
        .then((body: { data?: ModelsApiItem[] } | null) => {
          if (cancelled) return;
          if (!body?.data) {
            fetchedOnceRef.current = false;
            return;
          }
          succeeded = true;
          setFetchedModels(
            body.data.map((m) => ({
              slug: m.id,
              displayName: m.aether?.name || m.id,
              vendor: m.aether?.vendor || 'Aether',
              group: m.aether?.group || 'General',
              isFree: Boolean(m.aether?.free),
            }))
          );
        })
        .catch(() => {
          fetchedOnceRef.current = false;
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }

    return () => {
      cancelled = true;
      if (!succeeded && fetchedModels.length === 0) {
        fetchedOnceRef.current = false;
      }
      setLoading(false);
      window.clearTimeout(id);
    };
  }, [open, initialModels.length, fetchedModels.length]);

  const models = initialModels.length > 0 ? initialModels : fetchedModels;

  const matches = useMemo(() => {
    const term = query.trim().toLowerCase();
    const withoutDuplicateAuto = models.filter((m) => m.slug !== 'auto');
    if (!term) {
      return [AUTO_SEARCH_OPTION, ...withoutDuplicateAuto].slice(0, 9);
    }
    const candidates = [AUTO_SEARCH_OPTION, ...withoutDuplicateAuto];
    return candidates
      .filter(
        (model) =>
          model.displayName.toLowerCase().includes(term) ||
          model.slug.toLowerCase().includes(term) ||
          model.vendor.toLowerCase().includes(term) ||
          model.group.toLowerCase().includes(term)
      )
      .slice(0, 9);
  }, [models, query]);

  const choose = (slug: string) => {
    setOpen(false);
    router.push(`/playground?model=${encodeURIComponent(slug)}`);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="sm:hidden inline-flex items-center justify-center w-8 h-8 rounded-lg border transition-colors hover:border-[var(--border-strong)]"
        style={{
          borderColor: 'var(--border-color)',
          background: 'var(--bg-surface)',
          color: 'var(--text-secondary)',
        }}
        aria-label="Search models"
      >
        <Search className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
      </button>

      <button
        type="button"
        onClick={() => setOpen(true)}
        className="hidden sm:inline-flex items-center gap-2.5 h-8 pl-3 pr-2 rounded-lg border text-xs transition-colors hover:border-[var(--border-strong)]"
        style={{
          borderColor: 'var(--border-color)',
          background: 'var(--bg-surface)',
          color: 'var(--text-muted)',
          minWidth: '220px',
        }}
        aria-label="Search models"
      >
        <Search className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
        <span className="flex-1 text-left">Search models</span>
        <span className="inline-flex items-center gap-1" aria-hidden="true">
          <kbd
            className="text-[10px] font-mono px-1.5 py-0.5 rounded-[4px] border leading-none"
            style={{
              borderColor: 'var(--border-color)',
              background: 'var(--surface-raised)',
              color: 'var(--text-muted)',
            }}
          >
            ⌘
          </kbd>
          <kbd
            className="text-[10px] font-mono px-1.5 py-0.5 rounded-[4px] border leading-none"
            style={{
              borderColor: 'var(--border-color)',
              background: 'var(--surface-raised)',
              color: 'var(--text-muted)',
            }}
          >
            K
          </kbd>
        </span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4"
          style={{ background: 'rgba(0,0,0,0.55)' }}
          role="dialog"
          aria-modal="true"
          aria-label="Search models"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border overflow-hidden"
            style={{
              borderColor: 'var(--border-color)',
              background: 'var(--bg-elevated)',
              boxShadow: '0 8px 24px rgba(0, 0, 0, 0.16)',
            }}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center gap-2.5 px-4 h-12 border-b" style={{ borderColor: 'var(--border-color)' }}>
              <Search className="w-4 h-4 shrink-0" strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
              <input
                ref={inputRef}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && matches[0]) choose(matches[0].slug);
                }}
                placeholder="Search by name, maker, or family"
                className="flex-1 bg-transparent text-sm focus:outline-none"
                style={{ color: 'var(--text-primary)' }}
              />
            </div>

            <div className="max-h-[50vh] overflow-y-auto p-2 space-y-1">
              {loading && matches.length <= 1 && (
                <p className="px-3 py-2 text-xs" style={{ color: 'var(--text-muted)' }}>
                  Loading catalog
                </p>
              )}

              {matches.length === 0 ? (
                <div className="px-4 py-6 text-center space-y-3">
                  <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
                    {models.length === 0
                      ? 'The live model catalog is unavailable right now'
                      : 'No matching models'}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {query.trim() && (
                      <button
                        type="button"
                        onClick={() => setQuery('')}
                        className="btn btn-sm"
                      >
                        Clear search
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => choose('auto')}
                      className="btn btn-primary btn-sm"
                    >
                      Open Smart Router
                    </button>
                    <Link
                      href="/models"
                      onClick={() => setOpen(false)}
                      className="btn btn-sm"
                    >
                      <span>Browse catalog</span>
                      <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              ) : (
                <>
                  {matches.map((model) => (
                    <button
                      key={model.slug}
                      type="button"
                      onClick={() => choose(model.slug)}
                      className="w-full h-11 flex items-center gap-3 px-3 rounded-lg text-left transition-colors hover:bg-[var(--surface-raised)]"
                    >
                      <span className="w-6 flex items-center justify-center shrink-0">
                        {model.slug === 'auto' ? (
                          <Cpu className="w-4 h-4" strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
                        ) : (
                          <VendorMark vendor={model.vendor} size={20} />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13.5px] font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                          {model.displayName}
                        </span>
                        <span className="block text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                          {model.vendor} · {model.group}
                        </span>
                      </span>
                      <span
                        className="text-xs font-mono shrink-0"
                        style={{
                          color: model.isFree ? 'var(--success)' : 'var(--text-muted)',
                        }}
                      >
                        {model.isFree ? 'Free' : 'Metered'}
                      </span>
                    </button>
                  ))}

                  {!loading && models.length === 0 && (
                    <div
                      className="mt-2 pt-2 px-3 pb-1 border-t flex items-center justify-between gap-2 text-xs"
                      style={{ borderColor: 'var(--border-color)' }}
                    >
                      <span style={{ color: 'var(--text-muted)' }}>
                        Catalog metadata offline, Smart Router ready
                      </span>
                      <Link
                        href="/models"
                        onClick={() => setOpen(false)}
                        className="inline-flex items-center gap-1 font-medium shrink-0 hover:underline"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        <span>Browse catalog</span>
                        <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                      </Link>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
