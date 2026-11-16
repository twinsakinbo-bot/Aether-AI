'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Search, Zap } from 'lucide-react';
import { VendorMark } from '@/components/gateway/VendorMark';

/**
 * The model search.
 *
 * A catalogue of several hundred models is too many to pick from a dropdown,
 * so the playground has a search that finds a model by name, by maker, or by
 * family, and opens it.
 *
 * It is opened with the same key as every other command palette, because that
 * is where the hand already is.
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
    // The input has to exist before it can be focused.
    const id = window.setTimeout(() => inputRef.current?.focus(), 0);

    let cancelled = false;
    if (initialModels.length === 0 && !fetchedOnceRef.current) {
      fetchedOnceRef.current = true;
      setLoading(true);
      fetch('/api/v1/models')
        .then((res) => (res.ok ? res.json() : null))
        .then((body: { data?: ModelsApiItem[] } | null) => {
          if (cancelled || !body?.data) return;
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
          // Allow another attempt next time the palette opens if transient failure occurred.
          fetchedOnceRef.current = false;
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }

    return () => {
      cancelled = true;
      window.clearTimeout(id);
    };
  }, [open, initialModels.length]);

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
        className="sm:hidden inline-flex items-center justify-center w-8 h-8 rounded-xl border transition-colors"
        style={{
          borderColor: 'var(--border-color)',
          background: 'var(--bg-surface)',
          color: 'var(--text-secondary)',
        }}
        aria-label="Search the models"
      >
        <Search className="w-3.5 h-3.5" aria-hidden="true" />
      </button>

      <button
        type="button"
        onClick={() => setOpen(true)}
        className="hidden sm:inline-flex items-center gap-2 h-8 pl-3 pr-2 rounded-xl border text-xs transition-colors hover:border-[var(--border-strong)]"
        style={{
          borderColor: 'var(--border-color)',
          background: 'var(--bg-surface)',
          color: 'var(--text-muted)',
          minWidth: '220px',
        }}
        aria-label="Search the models"
      >
        <Search className="w-3.5 h-3.5" aria-hidden="true" />
        <span className="flex-1 text-left">Search models</span>
        <kbd
          className="text-[10px] font-mono px-1.5 py-0.5 rounded border"
          style={{ borderColor: 'var(--border-color)', color: 'var(--text-muted)' }}
        >
          ⌘K
        </kbd>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4"
          style={{ background: 'rgba(0,0,0,0.55)' }}
          role="dialog"
          aria-modal="true"
          aria-label="Search the models"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border overflow-hidden shadow-2xl"
            style={{ borderColor: 'var(--border-color)', background: 'var(--bg-elevated)' }}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center gap-2.5 px-4 h-12 border-b" style={{ borderColor: 'var(--border-color)' }}>
              <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
              <input
                ref={inputRef}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && matches[0]) choose(matches[0].slug);
                }}
                placeholder="Search by name, maker or family"
                className="flex-1 bg-transparent text-sm focus:outline-none"
                style={{ color: 'var(--text-primary)' }}
              />
            </div>

            <div className="max-h-[50vh] overflow-y-auto p-1.5">
              {loading && matches.length <= 1 && (
                <p className="px-3 py-2 text-xs" style={{ color: 'var(--text-muted)' }}>
                  Loading published models...
                </p>
              )}

              {matches.length === 0 ? (
                <div className="px-4 py-6 text-center space-y-3">
                  <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
                    {models.length === 0
                      ? 'The live model catalog is unavailable right now.'
                      : 'No model matches that search.'}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {query.trim() && (
                      <button
                        type="button"
                        onClick={() => setQuery('')}
                        className="px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors"
                        style={{
                          borderColor: 'var(--border-color)',
                          background: 'var(--bg-surface)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        Clear search
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => choose('auto')}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium transition-opacity hover:opacity-90"
                      style={{
                        background: 'var(--accent)',
                        color: 'var(--accent-contrast)',
                      }}
                    >
                      Open Smart Router
                    </button>
                    <Link
                      href="/models"
                      onClick={() => setOpen(false)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors"
                      style={{
                        borderColor: 'var(--border-color)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      <span>Browse full model catalog</span>
                      <ArrowRight className="w-3 h-3" aria-hidden="true" />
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
                      className="w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-left transition-colors hover:bg-[var(--accent-subtle)]"
                    >
                      {model.slug === 'auto' ? (
                        <span
                          className="w-[22px] h-[22px] rounded-md flex items-center justify-center shrink-0 border"
                          style={{
                            borderColor: 'var(--border-strong)',
                            background: 'var(--accent-subtle)',
                            color: 'var(--accent)',
                          }}
                        >
                          <Zap className="w-3.5 h-3.5" aria-hidden="true" />
                        </span>
                      ) : (
                        <VendorMark vendor={model.vendor} size={22} />
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13px] font-medium truncate">{model.displayName}</span>
                        <span className="block text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                          {model.vendor} · {model.group}
                        </span>
                      </span>
                      <span
                        className="text-[10px] font-mono px-1.5 py-0.5 rounded shrink-0"
                        style={{
                          background: model.isFree ? 'var(--success-subtle)' : 'var(--accent-subtle)',
                          color: model.isFree ? 'var(--success)' : 'var(--accent)',
                        }}
                      >
                        {model.isFree ? 'free' : 'metered'}
                      </span>
                    </button>
                  ))}

                  {!loading && models.length === 0 && (
                    <div
                      className="mt-1 pt-2 px-2.5 pb-1.5 border-t flex items-center justify-between gap-2 text-xs"
                      style={{ borderColor: 'var(--border-color)' }}
                    >
                      <span style={{ color: 'var(--text-muted)' }}>
                        Catalog metadata offline — Smart Router stays ready
                      </span>
                      <Link
                        href="/models"
                        onClick={() => setOpen(false)}
                        className="inline-flex items-center gap-1 font-medium shrink-0 hover:underline"
                        style={{ color: 'var(--accent)' }}
                      >
                        <span>Browse full model catalog</span>
                        <ArrowRight className="w-3 h-3" aria-hidden="true" />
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
