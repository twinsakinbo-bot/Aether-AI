'use client';

import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

/**
 * Split terminal & request/response ledger showcase.
 *
 * Left pane: SDK request tabs with clipboard copy.
 * Right pane: live JSON completion response with HTTP status and settled metrics.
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
  /** A response body, shown in the split right-hand panel or below. */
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
      setCopied(false);
    }
  };

  return (
    <div
      className="aether-card overflow-hidden rounded-2xl border text-left"
      style={{
        borderColor: 'var(--border-color)',
        background: 'var(--bg-surface)',
      }}
    >
      {/* Ledger header */}
      <div
        className="flex items-center justify-between gap-3 px-4 h-11 border-b"
        style={{ borderColor: 'var(--border-color)', background: 'var(--bg-code-header)' }}
      >
        <div
          role="tablist"
          aria-label="Request language"
          className="flex items-center gap-1"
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
              className="h-7 px-2.5 rounded-md text-xs font-mono transition-colors"
              style={{
                color: index === active ? 'var(--text-primary)' : 'var(--text-muted)',
                background: index === active ? 'var(--bg-surface)' : 'transparent',
                fontWeight: index === active ? 500 : 400,
                border: index === active ? '1px solid var(--border-color)' : '1px solid transparent',
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3 min-w-0">
          <span
            className="hidden md:inline font-mono text-xs truncate"
            style={{ color: 'var(--text-muted)' }}
          >
            {endpoint}
          </span>
          <button
            type="button"
            onClick={copy}
            className="shrink-0 inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-xs font-mono border transition-colors hover:border-[var(--border-strong)]"
            style={{
              color: copied ? 'var(--success)' : 'var(--text-secondary)',
              borderColor: copied ? 'var(--success)' : 'var(--border-color)',
              background: 'var(--bg-surface)',
            }}
            aria-label={copied ? 'Request copied' : 'Copy the request'}
          >
            {copied ? (
              <Check className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
            ) : (
              <Copy className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
            )}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </div>

      {/* Split view: Request & Live Response Ledger */}
      <div className={response ? 'grid lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[var(--border-color)]' : ''}>
        <div
          role="tabpanel"
          id={`code-panel-${current.id}`}
          aria-labelledby={`code-tab-${current.id}`}
          className={response ? 'lg:col-span-7 min-w-0 flex flex-col justify-between' : 'min-w-0'}
          style={{ background: 'var(--bg-code)' }}
        >
          <pre
            className="text-xs leading-[1.7] overflow-x-auto p-4 sm:p-5 font-mono tabular-nums"
            style={{ color: 'var(--text-primary)' }}
          >
            <code>{current.code}</code>
          </pre>

          <div
            className="px-4 sm:px-5 py-3 border-t flex flex-wrap items-center justify-between gap-2 text-xs font-mono"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
          >
            <span>OpenAI SDK compatible</span>
            <span>TLS 1.3 · Automatic failover</span>
          </div>
        </div>

        {response ? (
          <div className="lg:col-span-5 min-w-0 flex flex-col justify-between" style={{ background: 'var(--bg-surface)' }}>
            <div>
              <div
                className="flex items-center justify-between gap-2 px-4 py-2.5 border-b text-xs font-mono"
                style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-code-header)' }}
              >
                <span className="inline-flex items-center gap-1.5 font-medium" style={{ color: 'var(--text-primary)' }}>
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--success)]" aria-hidden="true" />
                  200 OK
                </span>
                {responseMeta ? (
                  <span className="truncate" style={{ color: 'var(--text-muted)' }}>
                    {responseMeta}
                  </span>
                ) : null}
              </div>

              <pre
                className="text-xs leading-[1.65] overflow-x-auto p-4 sm:p-5 font-mono tabular-nums"
                style={{ color: 'var(--text-secondary)' }}
              >
                <code>{response}</code>
              </pre>
            </div>

            <div
              className="px-4 sm:px-5 py-3 border-t flex items-center justify-between gap-2 text-xs font-mono tabular-nums"
              style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-code-header)' }}
            >
              <span className="inline-flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
                <Check className="w-3.5 h-3.5" strokeWidth={1.5} style={{ color: 'var(--success)' }} aria-hidden="true" />
                30 tokens settled
              </span>
              <span style={{ color: 'var(--accent)' }}>142ms TTFT · 118 tok/s</span>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
