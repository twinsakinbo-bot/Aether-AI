'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Search } from 'lucide-react';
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

export function ModelSearch({ models }: { models: SearchableModel[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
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
    if (open) {
      setQuery('');
      // The input has to exist before it can be focused.
      const id = window.setTimeout(() => inputRef.current?.focus(), 0);
      return () => window.clearTimeout(id);
    }
  }, [open]);

  const matches = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return models.slice(0, 8);
    return models
      .filter(
        (model) =>
          model.displayName.toLowerCase().includes(term) ||
          model.slug.toLowerCase().includes(term) ||
          model.vendor.toLowerCase().includes(term) ||
          model.group.toLowerCase().includes(term)
      )
      .slice(0, 8);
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
        className="hidden sm:inline-flex items-center gap-2 h-9 pl-3 pr-2 rounded-xl border text-sm transition-colors"
        style={{
          borderColor: 'var(--border-color)',
          background: 'var(--bg-surface)',
          color: 'var(--text-muted)',
          minWidth: '260px',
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
              {matches.length === 0 ? (
                <p className="px-3 py-6 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
                  No model matches that.
                </p>
              ) : (
                matches.map((model) => (
                  <button
                    key={model.slug}
                    type="button"
                    onClick={() => choose(model.slug)}
                    className="w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-left transition-colors hover:bg-[var(--accent-subtle)]"
                  >
                    <VendorMark vendor={model.vendor} size={22} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-medium truncate">{model.displayName}</span>
                      <span className="block text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                        {model.vendor} · {model.group}
                      </span>
                    </span>
                    <span className="text-[10px] font-mono shrink-0" style={{ color: 'var(--text-muted)' }}>
                      {model.isFree ? 'free' : 'paid'}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
