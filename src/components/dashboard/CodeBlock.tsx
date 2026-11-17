'use client';

import type { ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { CopyButton } from './CopyButton';

/** A code block with a copy button in its header. */
export function CodeBlock({ code, label }: { code: string; label?: string }) {
  return (
    <div
      className="rounded-xl border overflow-hidden"
      style={{ borderColor: 'var(--border-color)', background: 'var(--bg-code)' }}
    >
      <div
        className="flex items-center justify-between gap-3 px-3 py-2 border-b"
        style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-code-header)' }}
      >
        <span className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
          {label ?? 'Terminal'}
        </span>
        <CopyButton value={code} />
      </div>

      <pre
        className="px-3.5 py-3 overflow-x-auto text-xs leading-relaxed font-mono"
        style={{ color: 'var(--text-primary)' }}
      >
        <code>{code}</code>
      </pre>
    </div>
  );
}

/** A short warning banner. Used for the one-time key reveal. */
export function WarningNote({ children }: { children: ReactNode }) {
  return (
    <div
      className="flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs leading-relaxed"
      style={{
        borderColor: 'color-mix(in srgb, var(--warning) 32%, transparent)',
        background: 'var(--warning-subtle)',
        color: 'var(--text-primary)',
      }}
      role="alert"
    >
      <AlertTriangle
        className="w-4 h-4 shrink-0 mt-0.5"
        strokeWidth={1.5}
        style={{ color: 'var(--warning)' }}
        aria-hidden="true"
      />
      <span>{children}</span>
    </div>
  );
}
