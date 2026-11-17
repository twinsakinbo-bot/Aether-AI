'use client';

import React, { useRef, useState, useCallback, useEffect } from 'react';
import { createPortal } from 'react-dom';

export interface TooltipProps {
  content: React.ReactNode;
  children: React.ReactNode;
  side?: 'top' | 'bottom' | 'left' | 'right';
  className?: string;
  delay?: boolean;
}

export function Tooltip({
  content,
  children,
  side = 'top',
  className = '',
  delay = false,
}: TooltipProps) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState({ top: 0, left: 0 });
  const [mounted, setMounted] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setMounted(true);
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, []);

  const position = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const gap = 8;
    let top = 0;
    let left = 0;
    if (side === 'top') {
      top = r.top - gap;
      left = r.left + r.width / 2;
    } else if (side === 'bottom') {
      top = r.bottom + gap;
      left = r.left + r.width / 2;
    } else if (side === 'left') {
      top = r.top + r.height / 2;
      left = r.left - gap;
    } else {
      top = r.top + r.height / 2;
      left = r.right + gap;
    }
    setCoords({ top, left });
  }, [side]);

  const show = useCallback(() => {
    position();
    if (delay) {
      timeoutRef.current = setTimeout(() => setOpen(true), 150);
    } else {
      setOpen(true);
    }
  }, [position, delay]);

  const hide = useCallback(() => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    setOpen(false);
  }, []);

  if (!content) return <>{children}</>;

  const transform =
    side === 'top'
      ? 'translate(-50%, -100%)'
      : side === 'bottom'
      ? 'translate(-50%, 0)'
      : side === 'left'
      ? 'translate(-100%, -50%)'
      : 'translate(0, -50%)';

  return (
    <>
      <span
        ref={ref}
        className={`relative inline-flex items-center justify-center ${className}`}
        onMouseEnter={show}
        onMouseLeave={hide}
        onFocusCapture={show}
        onBlurCapture={hide}
      >
        {children}
      </span>
      {mounted && open && content
        ? createPortal(
            <span
              role="tooltip"
              style={{
                top: coords.top,
                left: coords.left,
                transform,
                background: 'var(--bg-elevated)',
                color: 'var(--text-primary)',
                borderColor: 'var(--border-color)',
                boxShadow: '0 8px 24px rgba(0, 0, 0, 0.14)',
              }}
              className="fixed z-[9999] pointer-events-none px-2.5 py-1.5 text-xs font-medium leading-none border rounded-lg whitespace-nowrap"
            >
              {content}
            </span>,
            document.body
          )
        : null}
    </>
  );
}