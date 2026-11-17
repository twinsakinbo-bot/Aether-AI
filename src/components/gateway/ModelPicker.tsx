'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import { VendorMark } from '@/components/gateway/VendorMark';

/**
 * The model picker.
 *
 * The list is drawn in a portal at the document level, because the composer
 * clips its own corners and a panel inside it would be cut off by the very
 * edge it is meant to sit on.
 */

export interface PickableModel {
  slug: string;
  displayName: string;
  vendor: string;
  group: string;
  isFree: boolean;
}

export function ModelPicker({
  models,
  value,
  onChange,
}: {
  models: PickableModel[];
  /** The chosen model, or "auto" for the gateway's own choice. */
  value: string;
  onChange: (slug: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);

  const selected = models.find((m) => m.slug === value) || null;

  // The panel is placed against the button, measured after it renders.
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const button = buttonRef.current;
      if (!button) return;
      const box = button.getBoundingClientRect();
      const panel = panelRef.current;
      const height = panel?.offsetHeight || 320;
      const width = panel?.offsetWidth || 320;

      const above = box.top - height - 8;
      const top = above > 8 ? above : Math.min(window.innerHeight - height - 8, box.bottom + 8);
      const left = Math.max(8, Math.min(window.innerWidth - width - 8, box.right - width));

      setPosition({ top, left });
    };

    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (panelRef.current?.contains(target)) return;
      if (buttonRef.current?.contains(target)) return;
      setOpen(false);
    };

    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="inline-flex items-center gap-2 h-9 pl-2.5 pr-2 rounded-xl border text-[13px] max-w-[280px] transition-colors"
        style={{ borderColor: 'var(--border-color)', color: 'var(--text-secondary)' }}
        aria-expanded={open}
        aria-haspopup="listbox"
      >
        {selected ? <VendorMark vendor={selected.vendor} size={16} /> : null}
        <span className="truncate">{selected ? selected.displayName : 'Auto'}</span>
        <span
          className="hidden sm:inline text-[10px] font-mono px-1.5 py-0.5 rounded border shrink-0"
          style={{ borderColor: 'var(--border-color)', color: 'var(--text-muted)' }}
        >
          default
        </span>
        <ChevronDown className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={panelRef}
            className="fixed z-50 w-80 max-h-[60vh] overflow-y-auto rounded-2xl border p-1.5 shadow-2xl"
            style={{
              top: position?.top ?? -9999,
              left: position?.left ?? -9999,
              borderColor: 'var(--border-color)',
              background: 'var(--bg-elevated)',
            }}
            role="listbox"
            aria-label="Choose a model"
          >
            <button
              type="button"
              onClick={() => {
                onChange('auto');
                setOpen(false);
              }}
              className="w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-left transition-colors hover:bg-[var(--accent-subtle)]"
              role="option"
              aria-selected={value === 'auto'}
            >
              <span
                className="w-5 h-5 rounded-md flex items-center justify-center shrink-0"
                style={{
                  background: value === 'auto' ? 'var(--accent-subtle)' : 'transparent',
                  color: 'var(--accent)',
                }}
              >
                {value === 'auto' ? <Check className="w-3 h-3" strokeWidth={1.5} aria-hidden="true" /> : null}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-medium">Auto</span>
                <span className="block text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  The gateway picks a model for the request
                </span>
              </span>
            </button>

            <div className="h-px my-1" style={{ background: 'var(--border-color)' }} />

            {models.map((option) => (
              <button
                key={option.slug}
                type="button"
                onClick={() => {
                  onChange(option.slug);
                  setOpen(false);
                }}
                className="w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-left transition-colors hover:bg-[var(--accent-subtle)]"
                role="option"
                aria-selected={value === option.slug}
              >
                <VendorMark vendor={option.vendor} size={20} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-medium truncate">{option.displayName}</span>
                  <span className="block text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                    {option.vendor} · {option.group}
                  </span>
                </span>
                <span className="text-[10px] font-mono shrink-0" style={{ color: 'var(--text-muted)' }}>
                  {option.isFree ? 'free' : 'paid'}
                </span>
              </button>
            ))}
          </div>,
          document.body
        )}
    </>
  );
}
