'use client';

import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

/**
 * A code sample with a working copy button.
 *
 * The copy uses the async clipboard API with a selection-based fallback,
 * because the clipboard API is unavailable on insecure origins and in some
 * embedded browsers. Without the fallback the button silently does nothing.
 */
export function CodeBlock({
  code,
  language = 'bash',
  label,
}: {
  code: string;
  language?: string;
  label?: string;
}) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(code);
      } else {
        const area = document.createElement('textarea');
        area.value = code;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        document.body.removeChild(area);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // A blocked clipboard is not worth an error dialog. The text is still
      // selectable in the block.
      setCopied(false);
    }
  };

  return (
    <div
      className="rounded-xl overflow-hidden border"
      style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}
    >
      <div
        className="flex items-center justify-between px-3.5 h-9 border-b"
        style={{ borderColor: 'var(--border-color)', background: 'var(--bg-sidebar)' }}
      >
        <span className="text-[11px] font-mono" style={{ color: 'var(--text-muted)' }}>
          {label || language}
        </span>
        <button
          type="button"
          onClick={copy}
          className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-medium transition-colors"
          style={{ color: copied ? 'var(--accent)' : 'var(--text-muted)' }}
          aria-label={copied ? 'Copied' : 'Copy code'}
        >
          {copied ? (
            <>
              <Check className="w-3 h-3" strokeWidth={1.5} aria-hidden="true" />
              Copied
            </>
          ) : (
            <>
              <Copy className="w-3 h-3" strokeWidth={1.5} aria-hidden="true" />
              Copy
            </>
          )}
        </button>
      </div>
      <pre
        className="text-[12px] sm:text-[13px] leading-relaxed overflow-x-auto p-4 font-mono"
        style={{ color: 'var(--text-primary)' }}
      >
        <code>{code}</code>
      </pre>
    </div>
  );
}
