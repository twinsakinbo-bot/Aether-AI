'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Sparkles,
  X,
  ArrowRight,
  Zap,
  ShieldCheck,
  Cpu,
  Layers,
  Check,
  CheckCircle2,
  Lock,
} from 'lucide-react';

interface ModelHighlight {
  id: string;
  name: string;
  provider: string;
  badge: string;
  tier: 'free' | 'pro';
  context: string;
  description: string;
}

const HIGHLIGHTED_MODELS: ModelHighlight[] = [
  {
    id: 'gemini-2.5-flash',
    name: 'Gemini 2.5 Flash',
    provider: 'Google AI Studio',
    badge: '100% Free Tier',
    tier: 'free',
    context: '1,048,576 tokens',
    description: 'Ultra-fast multimodal reasoning with 15 RPM free tier allowance.',
  },
  {
    id: 'gemma-2-27b-it',
    name: 'Gemma 2 27B',
    provider: 'Google AI Studio',
    badge: '100% Free Tier',
    tier: 'free',
    context: '8,192 tokens',
    description: 'High-performance open-weight model with exceptional coding accuracy.',
  },
  {
    id: 'deepseek-chat',
    name: 'DeepSeek V3',
    provider: 'DeepSeek',
    badge: 'Free & Low-Cost',
    tier: 'free',
    context: '64,000 tokens',
    description: 'SOTA general intelligence with near-zero token inference costs.',
  },
  {
    id: 'gemini-2.5-pro',
    name: 'Gemini 2.5 Pro',
    provider: 'Google AI Studio',
    badge: 'Pro Tier',
    tier: 'pro',
    context: '2,097,152 tokens',
    description: 'Deep analytical reasoning, massive 2M context, and code execution.',
  },
  {
    id: 'claude-3-7-sonnet-20250219',
    name: 'Claude 3.7 Sonnet',
    provider: 'Anthropic',
    badge: 'Pro Flagship',
    tier: 'pro',
    context: '200,000 tokens',
    description: 'Hybrid reasoning with customizable thinking budget and live failover.',
  },
  {
    id: 'gpt-4o',
    name: 'GPT-4o',
    provider: 'OpenAI',
    badge: 'Pro Metered',
    tier: 'pro',
    context: '128,000 tokens',
    description: 'Omni multimodal powerhouse with zero markup through your wallet balance.',
  },
];

const STORAGE_KEY = 'aether_seen_model_announcement_v1';

export function ModelAnnouncementModal() {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [filter, setFilter] = useState<'all' | 'free' | 'pro'>('all');
  const [isOpen, setIsOpen] = useState(false);

  const openModal = () => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      try {
        dialog.showModal();
        setIsOpen(true);
      } catch {
        // Fallback for older DOM implementations
        dialog.setAttribute('open', 'true');
        setIsOpen(true);
      }
    }
  };

  const closeModal = () => {
    const dialog = dialogRef.current;
    if (dialog && dialog.open) {
      dialog.close();
      setIsOpen(false);
    }
    try {
      localStorage.setItem(STORAGE_KEY, '1');
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    // Check if dismissed before
    try {
      const seen = localStorage.getItem(STORAGE_KEY);
      if (!seen) {
        const timer = setTimeout(() => {
          openModal();
        }, 500);
        return () => clearTimeout(timer);
      }
    } catch {
      // Storage unavailable
    }
  }, []);

  useEffect(() => {
    const handleTrigger = () => {
      openModal();
    };

    window.addEventListener('aether:open-announcements', handleTrigger);
    return () => {
      window.removeEventListener('aether:open-announcements', handleTrigger);
    };
  }, []);

  // Fallback light-dismiss: detect clicks outside the dialog bounding box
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

  const filteredModels = HIGHLIGHTED_MODELS.filter((m) => {
    if (filter === 'free') return m.tier === 'free';
    if (filter === 'pro') return m.tier === 'pro';
    return true;
  });

  return (
    <>
      <style jsx global>{`
        dialog#model-announcement-dialog:modal {
          /* Prevent page scroll under modal dialog */
          overscroll-behavior: contain;
        }
        dialog#model-announcement-dialog::backdrop {
          background-color: rgba(0, 0, 0, 0.75);
          backdrop-filter: blur(6px);
          overflow: hidden;
          overscroll-behavior: contain;
        }
      `}</style>

      {/* MANDATORY: Use closedby="any" to enable light-dismiss behavior */}
      <dialog
        ref={dialogRef}
        id="model-announcement-dialog"
        {...{ closedby: 'any' }}
        aria-labelledby="announcement-modal-title"
        onClick={handleBackdropClick}
        className="fixed inset-0 z-50 m-auto max-w-2xl w-[92vw] rounded-3xl border border-[var(--border-strong)] bg-[var(--surface-raised)] p-0 text-[var(--fg)] shadow-2xl backdrop:bg-black/75 focus:outline-none"
      >
        <div className="relative overflow-hidden rounded-3xl">
          {/* Top Banner Graphic with Gradient (xKiro style) */}
          <div className="relative overflow-hidden bg-gradient-to-br from-[#10b981]/25 via-[#3b82f6]/15 to-[#0b0f19] p-6 sm:p-8 border-b border-[var(--border)]">
            <div
              aria-hidden
              className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-[#10b981]/30 blur-3xl"
            />
            <div
              aria-hidden
              className="pointer-events-none absolute left-1/3 -bottom-10 h-36 w-36 rounded-full bg-[#3b82f6]/25 blur-2xl"
            />

            {/* Close Button (X) */}
            <button
              type="button"
              onClick={closeModal}
              aria-label="Close announcement modal"
              className="absolute top-4 right-4 rounded-xl p-1.5 text-[var(--fg-muted)] hover:text-[var(--fg)] hover:bg-[var(--surface)]/60 transition-colors"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="relative">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-[#10b981]/40 bg-[#10b981]/15 px-3 py-1 text-xs font-semibold text-[#10b981]">
                <Sparkles className="h-3.5 w-3.5" />
                <span>56 Google Models Live</span>
              </div>

              <h2
                id="announcement-modal-title"
                className="mt-3 text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--fg)]"
              >
                Free &amp; Paid Models Live Now
              </h2>

              <p className="mt-2 text-xs sm:text-sm leading-relaxed text-[var(--fg-muted)] max-w-xl">
                Aether now directly routes to the full suite of <strong className="text-[var(--fg)]">Google AI Studio</strong> models,
                including Gemini 2.5 Flash, Gemma 2, and Gemini 2.5 Pro. Compare free vs paid models with zero markup.
              </p>
            </div>
          </div>

          {/* Body Content */}
          <div className="p-6 sm:p-7 space-y-5 max-h-[60vh] overflow-y-auto">
            {/* Filter Tabs */}
            <div className="flex items-center justify-between flex-wrap gap-2">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--fg-subtle)]">
                Featured Live Catalog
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
                  All (56)
                </button>
                <button
                  type="button"
                  onClick={() => setFilter('free')}
                  className={`rounded-lg px-2.5 py-1 font-medium transition-all ${
                    filter === 'free'
                      ? 'bg-[#10b981] text-black font-semibold'
                      : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
                  }`}
                >
                  100% Free
                </button>
                <button
                  type="button"
                  onClick={() => setFilter('pro')}
                  className={`rounded-lg px-2.5 py-1 font-medium transition-all ${
                    filter === 'pro'
                      ? 'bg-[#3b82f6] text-white font-semibold'
                      : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
                  }`}
                >
                  Pro &amp; Metered
                </button>
              </div>
            </div>

            {/* Model Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {filteredModels.map((m) => (
                <div
                  key={m.id}
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 flex flex-col justify-between hover:border-[var(--border-strong)] transition-colors"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-xs text-[var(--fg)] truncate">
                        {m.name}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${
                          m.tier === 'free'
                            ? 'bg-[#10b981]/15 text-[#10b981] border border-[#10b981]/30'
                            : 'bg-[#3b82f6]/15 text-[#3b82f6] border border-[#3b82f6]/30'
                        }`}
                      >
                        {m.badge}
                      </span>
                    </div>

                    <p className="mt-1 text-[11px] text-[var(--fg-muted)] leading-snug line-clamp-2">
                      {m.description}
                    </p>
                  </div>

                  <div className="mt-3 pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between text-[10px] text-[var(--fg-subtle)]">
                    <span className="font-mono">{m.provider}</span>
                    <span className="font-mono">{m.context}</span>
                  </div>
                </div>
              ))}
            </div>

            {/* Free vs Paid Transparency Info Box */}
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 text-xs space-y-1.5">
              <div className="flex items-center gap-1.5 font-semibold text-[var(--fg)]">
                <ShieldCheck className="h-4 w-4 text-[var(--accent)]" />
                How Pricing Works on Aether:
              </div>
              <p className="text-[11.5px] text-[var(--fg-muted)] leading-relaxed">
                <strong className="text-[var(--fg)]">Free Models</strong> are fully covered by your daily 1,000,000 token grant and Google AI Studio free tier limits. <strong className="text-[var(--fg)]">Paid Models</strong> draw from your instant wallet balance at raw pass-through cost without markup.
              </p>
            </div>
          </div>

          {/* Bottom Action Footer (xKiro style) */}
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
              Explore models <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
