'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Sparkles, X, ArrowRight, ShieldCheck } from 'lucide-react';

/**
 * One model the announcement features.
 *
 * The list is not curated in this file. It comes from the catalogue in the
 * database, so a model that is disabled or removed upstream disappears here
 * too, and the counts on the badges match what the API actually serves.
 */
export interface AnnouncedModel {
  slug: string;
  name: string;
  /** The maker. Public. The backend that serves the model is not. */
  vendor: string;
  tier: 'free' | 'paid';
  context: string;
  description: string;
}

interface CataloguePayload {
  models: AnnouncedModel[];
  totalModels: number;
  freeModels: number;
}

const STORAGE_KEY = 'aether_seen_model_announcement_v2';

const EMPTY: CataloguePayload = { models: [], totalModels: 0, freeModels: 0 };

export function ModelAnnouncementModal() {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [filter, setFilter] = useState<'all' | 'free' | 'paid'>('all');
  const [catalogue, setCatalogue] = useState<CataloguePayload>(EMPTY);

  const openModal = () => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      try {
        dialog.showModal();
      } catch {
        // Older browsers without <dialog> support.
        dialog.setAttribute('open', 'true');
      }
    }
  };

  const closeModal = () => {
    const dialog = dialogRef.current;
    if (dialog && dialog.open) {
      dialog.close();
    }
    try {
      localStorage.setItem(STORAGE_KEY, '1');
    } catch {
      // Storage can be blocked; the modal just opens again next time.
    }
  };

  /**
   * The catalogue arrives from the browser rather than from the server.
   *
   * The dashboard layout wraps every account page, so reading the catalogue
   * there would make every one of those pages wait on the database. The modal
   * opens after the page is already on screen, so the read happens in the
   * background and costs the reader nothing.
   */
  useEffect(() => {
    let cancelled = false;

    fetch('/api/announcements/models')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: CataloguePayload | null) => {
        if (cancelled || !data) return;
        setCatalogue(data);
      })
      .catch(() => {
        // The modal is optional. A failed read leaves it empty.
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const handleTrigger = () => openModal();

    window.addEventListener('aether:open-announcements', handleTrigger);
    return () => {
      window.removeEventListener('aether:open-announcements', handleTrigger);
    };
  }, []);

  const filteredModels = useMemo(
    () =>
      catalogue.models.filter((m) => {
        if (filter === 'free') return m.tier === 'free';
        if (filter === 'paid') return m.tier === 'paid';
        return true;
      }),
    [catalogue.models, filter]
  );

  const handleBackdropClick = (e: React.MouseEvent<HTMLDialogElement>) => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const rect = dialog.getBoundingClientRect();
    const isInDialog =
      rect.top <= e.clientY &&
      e.clientY <= rect.top + rect.height &&
      rect.left <= e.clientX &&
      e.clientX <= rect.left + rect.width;

    if (!isInDialog) {
      closeModal();
    }
  };

  const { totalModels, freeModels } = catalogue;
  const title =
    totalModels > 0 ? `${totalModels} models live right now` : 'The catalogue is still building';
  const subtitle =
    totalModels > 0
      ? `Every id below works on the gateway today. ${freeModels} of them are free on the free plan.`
      : 'The first sync is running. Give it a minute and this list fills in on its own.';

  return (
    <>
      <style jsx global>{`
        dialog#model-announcement-dialog:modal {
          overscroll-behavior: contain;
        }
        dialog#model-announcement-dialog::backdrop {
          background-color: rgba(0, 0, 0, 0.72);
          backdrop-filter: blur(6px);
          overflow: hidden;
          overscroll-behavior: contain;
        }
      `}</style>

      <dialog
        ref={dialogRef}
        id="model-announcement-dialog"
        {...{ closedby: 'any' }}
        aria-labelledby="announcement-modal-title"
        onClick={handleBackdropClick}
        className="fixed inset-0 z-50 m-auto max-w-2xl w-[92vw] rounded-3xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-0 text-[var(--fg)] shadow-2xl backdrop:bg-black/75 focus:outline-none"
      >
        <div className="relative overflow-hidden rounded-3xl">
          <div
            className="relative overflow-hidden p-6 sm:p-8 border-b border-[var(--border)]"
            style={{ background: 'linear-gradient(145deg, var(--accent-subtle) 0%, var(--bg-surface) 80%)' }}
          >
            <div
              aria-hidden
              className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-[var(--accent)]/20 blur-3xl"
            />
            <div
              aria-hidden
              className="pointer-events-none absolute left-1/3 -bottom-10 h-36 w-36 rounded-full bg-cyan-500/15 blur-2xl"
            />

            <button
              type="button"
              onClick={closeModal}
              aria-label="Close announcement modal"
              className="absolute top-4 right-4 rounded-xl p-1.5 text-[var(--fg-muted)] hover:text-[var(--fg)] hover:bg-[var(--surface-raised)] transition-colors"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="relative">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--accent-subtle)] px-3 py-1 text-xs font-semibold text-[var(--accent)]">
                <Sparkles className="h-3.5 w-3.5" />
                <span>{totalModels > 0 ? `${totalModels} live on the gateway` : 'Catalogue syncing'}</span>
              </div>

              <h2
                id="announcement-modal-title"
                className="mt-3 text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--fg)]"
              >
                {title}
              </h2>

              <p className="mt-2 text-xs sm:text-sm leading-relaxed text-[var(--fg-muted)] max-w-xl">
                {subtitle}
              </p>
            </div>
          </div>

          <div className="p-6 sm:p-7 space-y-5 max-h-[60vh] overflow-y-auto">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--fg-subtle)]">
                Straight from the live catalogue
              </span>
              <div className="flex items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1 text-xs">
                <button
                  type="button"
                  onClick={() => setFilter('all')}
                  className={`rounded-lg px-2.5 py-1 font-medium transition-all ${
                    filter === 'all'
                      ? 'bg-[var(--accent)] text-[var(--accent-contrast)] font-semibold'
                      : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
                  }`}
                >
                  All ({totalModels})
                </button>
                <button
                  type="button"
                  onClick={() => setFilter('free')}
                  className={`rounded-lg px-2.5 py-1 font-medium transition-all ${
                    filter === 'free'
                      ? 'bg-[var(--success)] text-[var(--bg-main)] font-semibold'
                      : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
                  }`}
                >
                  Free ({freeModels})
                </button>
                <button
                  type="button"
                  onClick={() => setFilter('paid')}
                  className={`rounded-lg px-2.5 py-1 font-medium transition-all ${
                    filter === 'paid'
                      ? 'bg-[var(--accent)] text-[var(--accent-contrast)] font-semibold'
                      : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
                  }`}
                >
                  Metered ({totalModels - freeModels})
                </button>
              </div>
            </div>

            {filteredModels.length === 0 ? (
              <p className="text-sm text-[var(--fg-muted)] py-8 text-center">
                {totalModels > 0
                  ? 'No models in this tier yet. The catalogue syncs from the providers, so this fills in on its own.'
                  : 'The catalogue is syncing from the providers. This fills in on its own.'}
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {filteredModels.map((m) => (
                  <Link
                    key={m.slug}
                    href={`/models/${m.slug}`}
                    onClick={closeModal}
                    className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 flex flex-col justify-between hover:border-[var(--border-strong)] transition-colors"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-xs text-[var(--fg)] truncate">
                          {m.name}
                        </span>
                        <span
                          className="rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider shrink-0 border"
                          style={
                            m.tier === 'free'
                              ? {
                                  background: 'var(--success-subtle)',
                                  color: 'var(--success)',
                                  borderColor: 'color-mix(in srgb, var(--success) 30%, transparent)',
                                }
                              : {
                                  background: 'var(--accent-subtle)',
                                  color: 'var(--accent)',
                                  borderColor: 'var(--border-strong)',
                                }
                          }
                        >
                          {m.tier === 'free' ? 'Free' : 'Metered'}
                        </span>
                      </div>

                      <p className="mt-1 text-[11px] text-[var(--fg-muted)] leading-snug line-clamp-2">
                        {m.description}
                      </p>
                    </div>

                    <div className="mt-3 pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between text-[10px] text-[var(--fg-subtle)]">
                      <span className="font-mono">{m.vendor || 'Aether'}</span>
                      <span className="font-mono">{m.context}</span>
                    </div>
                  </Link>
                ))}
              </div>
            )}

            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 text-xs space-y-1.5">
              <div className="flex items-center gap-1.5 font-semibold text-[var(--fg)]">
                <ShieldCheck className="h-4 w-4 text-[var(--accent)]" />
                How the pricing works
              </div>
              <p className="text-[11.5px] text-[var(--fg-muted)] leading-relaxed">
                Free models come out of your daily token allowance. Metered models draw from your wallet
                at the provider&rsquo;s own rate, and there is no markup on top.
              </p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 p-5 sm:px-7 border-t border-[var(--border)] bg-[var(--surface)]">
            <button
              type="button"
              onClick={closeModal}
              className="rounded-xl px-4 py-2 text-xs font-semibold text-[var(--fg-muted)] hover:text-[var(--fg)] hover:bg-[var(--surface-raised)] transition-colors"
            >
              Maybe later
            </button>

            <button
              type="button"
              onClick={() => {
                closeModal();
                router.push('/playground');
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-contrast)] hover:opacity-90 shadow-sm transition-opacity"
            >
              Try one now <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
