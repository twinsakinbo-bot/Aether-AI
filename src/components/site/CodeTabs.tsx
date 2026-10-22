'use client';

import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

/**
 * The request panel that sits in the landing page hero.
 *
 * Three languages behind one panel, with a copy button that really copies.
 * The copy uses the async clipboard API with a selection-based fallback,
 * because the clipboard API is unavailable on insecure origins and in some
 * embedded browsers, and a button that silently does nothing is worse than
 * no button at all.
 */
export interface CodeTab {
  id: string;
  label: string;
  code: string;
}

export function CodeTabs({
  tabs,
  endpoint,
  response,
  responseMeta,
}: {
  tabs: CodeTab[];
  /** The route the request is sent to, shown in the panel header. */
  endpoint: string;
  /** A response body, shown under the request. */
  response?: string;
  /** The response headers, shown on the strip above the body. */
  responseMeta?: string;
}) {
  const [active, setActive] = useState(0);
  const [copied, setCopied] = useState(false);

  const current = tabs[active] ?? tabs[0];

  const copy = async () => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(current.code);
      } else {
        const area = document.createElement('textarea');
        area.value = current.code;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        document.body.removeChild(area);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // A blocked clipboard is not worth an error dialog. The text in the
      // panel stays selectable either way.
      setCopied(false);
    }
  };

  return (
    <div
      className="overflow-hidden rounded-2xl border"
      style={{
        borderColor: 'var(--border-color)',
        background: 'var(--bg-surface)',
        boxShadow:
          '0 48px 96px -48px rgba(0, 0, 0, 0.65), inset 0 1px 0 0 color-mix(in srgb, var(--text-primary) 7%, transparent)',
      }}
    >
      {/* header: the route, and the copy control */}
      <div
        className="flex items-center gap-3 px-3 sm:px-4 h-11 border-b"
        style={{ borderColor: 'var(--border-color)', background: 'var(--bg-sidebar)' }}
      >
        <span className="font-mono text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
          {endpoint}
        </span>
        <button
          type="button"
          onClick={copy}
          className="ml-auto shrink-0 inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-medium transition-colors"
          style={{ color: copied ? 'var(--accent)' : 'var(--text-muted)' }}
          aria-label={copied ? 'Request copied' : 'Copy the request'}
        >
          {copied ? (
            <Check className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
          )}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>

      {/* language tabs */}
      <div
        role="tablist"
        aria-label="Request language"
        className="flex items-center gap-1 px-2 sm:px-3 h-10 border-b"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        {tabs.map((tab, index) => (
          <button
            key={tab.id}
            id={`code-tab-${tab.id}`}
            type="button"
            role="tab"
            aria-selected={index === active}
            aria-controls={`code-panel-${tab.id}`}
            onClick={() => setActive(index)}
            className="px-2.5 py-1 rounded-md text-[12px] font-mono transition-colors"
            style={{
              color: index === active ? 'var(--accent)' : 'var(--text-muted)',
              background: index === active ? 'var(--accent-subtle)' : 'transparent',
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* request body */}
      <div
        role="tabpanel"
        id={`code-panel-${current.id}`}
        aria-labelledby={`code-tab-${current.id}`}
        className="min-w-0"
      >
        <pre
          className="text-[11.5px] sm:text-[12.5px] leading-[1.7] overflow-x-auto p-4 font-mono"
          style={{ color: 'var(--text-primary)' }}
        >
          <code>{current.code}</code>
        </pre>
      </div>

      {response ? (
        <>
          <div
            className="flex items-center gap-3 px-4 h-9 border-t"
            style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-sidebar)' }}
          >
            <span
              className="shrink-0 text-[10px] font-mono uppercase tracking-wider"
              style={{ color: 'var(--text-muted)' }}
            >
              Response
            </span>
            {responseMeta ? (
              <span className="truncate text-[10px] font-mono" style={{ color: 'var(--text-muted)' }}>
                {responseMeta}
              </span>
            ) : null}
          </div>
          <pre
            className="text-[11.5px] sm:text-[12.5px] leading-[1.7] overflow-x-auto p-4 font-mono"
            style={{ color: 'var(--text-secondary)' }}
          >
            <code>{response}</code>
          </pre>
        </>
      ) : null}
    </div>
  );
}
