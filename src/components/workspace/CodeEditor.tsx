'use client';

import { useCallback, useMemo, useRef, useState } from 'react';
import hljs from 'highlight.js/lib/core';
import javascript from 'highlight.js/lib/languages/javascript';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import css from 'highlight.js/lib/languages/css';
import json from 'highlight.js/lib/languages/json';
import python from 'highlight.js/lib/languages/python';
import markdown from 'highlight.js/lib/languages/markdown';
import bash from 'highlight.js/lib/languages/bash';
import sql from 'highlight.js/lib/languages/sql';
import go from 'highlight.js/lib/languages/go';
import rust from 'highlight.js/lib/languages/rust';
import yaml from 'highlight.js/lib/languages/yaml';
import { Check, Copy, X } from 'lucide-react';
import { computeLineDiff } from '@/lib/workspace/files';

let languagesRegistered = false;
function ensureLanguages() {
  if (languagesRegistered) return;
  hljs.registerLanguage('javascript', javascript);
  hljs.registerLanguage('typescript', typescript);
  hljs.registerLanguage('xml', xml);
  hljs.registerLanguage('html', xml);
  hljs.registerLanguage('css', css);
  hljs.registerLanguage('json', json);
  hljs.registerLanguage('python', python);
  hljs.registerLanguage('markdown', markdown);
  hljs.registerLanguage('bash', bash);
  hljs.registerLanguage('sql', sql);
  hljs.registerLanguage('go', go);
  hljs.registerLanguage('rust', rust);
  hljs.registerLanguage('yaml', yaml);
  languagesRegistered = true;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function highlightCode(code: string, language: string): string {
  ensureLanguages();
  const normalized = language === 'html' ? 'xml' : language;
  if (!code) return '';
  if (normalized && normalized !== 'plaintext' && hljs.getLanguage(normalized)) {
    try {
      return hljs.highlight(code, { language: normalized, ignoreIllegals: true }).value;
    } catch {
      return escapeHtml(code);
    }
  }
  return escapeHtml(code);
}

export interface DiffProposal {
  path: string;
  content: string;
  isNew: boolean;
}

export function CodeEditor({
  path,
  language,
  value,
  onChange,
  onRun,
  diffProposal,
  onAcceptDiff,
  onDismissDiff,
}: {
  path: string;
  language: string;
  value: string;
  onChange: (next: string) => void;
  onRun?: () => void;
  diffProposal?: DiffProposal | null;
  onAcceptDiff?: () => void;
  onDismissDiff?: () => void;
}) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const preRef = useRef<HTMLPreElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);
  const [cursor, setCursor] = useState({ line: 1, col: 1 });
  const [copied, setCopied] = useState(false);

  const lineCount = useMemo(() => {
    if (!value) return 1;
    return value.split('\n').length;
  }, [value]);

  const highlightedHtml = useMemo(() => {
    const trailing = value.endsWith('\n') ? `${value} ` : value;
    return highlightCode(trailing, language);
  }, [value, language]);

  const diffSummary = useMemo(() => {
    if (!diffProposal) return null;
    return computeLineDiff(diffProposal.isNew ? '' : value, diffProposal.content);
  }, [diffProposal, value]);

  const syncScroll = useCallback(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    if (preRef.current) {
      preRef.current.scrollTop = ta.scrollTop;
      preRef.current.scrollLeft = ta.scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = ta.scrollTop;
    }
  }, []);

  const updateCursor = useCallback(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    const pos = ta.selectionStart || 0;
    const before = ta.value.slice(0, pos);
    const lines = before.split('\n');
    setCursor({
      line: lines.length,
      col: (lines[lines.length - 1]?.length ?? 0) + 1,
    });
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && (e.key === 'Enter' || e.key.toLowerCase() === 's')) {
      e.preventDefault();
      onRun?.();
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      const ta = e.currentTarget;
      const start = ta.selectionStart;
      const end = ta.selectionEnd;

      if (e.shiftKey) {
        const lineStart = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
        if (value.slice(lineStart, lineStart + 2) === '  ') {
          const next = value.slice(0, lineStart) + value.slice(lineStart + 2);
          onChange(next);
          requestAnimationFrame(() => {
            ta.selectionStart = Math.max(lineStart, start - 2);
            ta.selectionEnd = Math.max(lineStart, end - 2);
            updateCursor();
          });
        }
        return;
      }

      const next = `${value.slice(0, start)}  ${value.slice(end)}`;
      onChange(next);
      requestAnimationFrame(() => {
        ta.selectionStart = start + 2;
        ta.selectionEnd = start + 2;
        updateCursor();
      });
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  if (diffProposal && diffSummary) {
    return (
      <div className="flex-1 min-h-0 flex flex-col" style={{ background: 'var(--bg-code)' }}>
        <div
          className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 border-b text-xs"
          style={{ borderColor: 'var(--border-color)', background: 'var(--bg-code-header)' }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-mono font-medium truncate" style={{ color: 'var(--text-primary)' }}>
              Diff preview · {diffProposal.path}
            </span>
            <span className="font-mono tabular-nums" style={{ color: 'var(--success)' }}>
              +{diffSummary.added}
            </span>
            <span className="font-mono tabular-nums" style={{ color: 'var(--danger)' }}>
              -{diffSummary.removed}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onDismissDiff} className="btn btn-sm">
              <X className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
              Close diff
            </button>
            <button type="button" onClick={onAcceptDiff} className="btn btn-primary btn-sm">
              <Check className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
              Apply to file
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-auto p-2 aether-code-editor">
          {diffSummary.lines.map((entry, idx) => {
            const bg =
              entry.type === 'add'
                ? 'var(--success-subtle)'
                : entry.type === 'del'
                  ? 'var(--danger-subtle)'
                  : 'transparent';
            const prefix = entry.type === 'add' ? '+' : entry.type === 'del' ? '-' : ' ';
            const prefixColor =
              entry.type === 'add'
                ? 'var(--success)'
                : entry.type === 'del'
                  ? 'var(--danger)'
                  : 'var(--text-muted)';

            return (
              <div
                key={`${idx}-${entry.type}`}
                className="flex items-start px-2 whitespace-pre"
                style={{ background: bg }}
              >
                <span
                  className="w-9 shrink-0 text-right pr-2 select-none tabular-nums text-[11px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {entry.oldNum ?? ''}
                </span>
                <span
                  className="w-9 shrink-0 text-right pr-2 select-none tabular-nums text-[11px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {entry.newNum ?? ''}
                </span>
                <span className="w-4 shrink-0 select-none" style={{ color: prefixColor }}>
                  {prefix}
                </span>
                <span style={{ color: 'var(--text-primary)' }}>{entry.line || ' '}</span>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col" style={{ background: 'var(--bg-code)' }}>
      {/* Main synchronized gutter + highlighted pre + transparent editable textarea */}
      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        <div
          ref={gutterRef}
          aria-hidden="true"
          className="w-11 shrink-0 overflow-hidden select-none text-right pr-2.5 py-4 border-r aether-code-editor tabular-nums"
          style={{
            borderColor: 'var(--border-subtle)',
            background: 'var(--bg-code)',
            color: 'var(--text-muted)',
          }}
        >
          {Array.from({ length: lineCount }, (_, i) => (
            <div key={i + 1}>{i + 1}</div>
          ))}
        </div>

        <div className="relative flex-1 min-w-0 min-h-0 overflow-hidden">
          <pre
            ref={preRef}
            aria-hidden="true"
            className="aether-code-editor absolute inset-0 m-0 p-4 overflow-hidden pointer-events-none whitespace-pre"
            style={{ color: 'var(--text-primary)' }}
          >
            <code
              className="hljs"
              style={{ background: 'transparent', padding: 0 }}
              dangerouslySetInnerHTML={{ __html: highlightedHtml }}
            />
          </pre>

          <textarea
            ref={textareaRef}
            aria-label={`Code editor for ${path}`}
            value={value}
            onChange={(e) => {
              onChange(e.target.value);
              updateCursor();
            }}
            onScroll={syncScroll}
            onKeyDown={handleKeyDown}
            onClick={updateCursor}
            onKeyUp={updateCursor}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            wrap="off"
            className="aether-code-editor absolute inset-0 w-full h-full m-0 p-4 resize-none border-0 outline-none overflow-auto whitespace-pre bg-transparent text-transparent"
            style={{ caretColor: 'var(--accent)' }}
          />
        </div>
      </div>

      {/* Editor status footer */}
      <div
        className="h-7 px-3 border-t flex items-center justify-between gap-3 text-[11px] font-mono tabular-nums shrink-0"
        style={{
          borderColor: 'var(--border-subtle)',
          background: 'var(--bg-surface)',
          color: 'var(--text-muted)',
        }}
      >
        <div className="flex items-center gap-3 min-w-0 truncate">
          <span className="truncate" style={{ color: 'var(--text-secondary)' }}>
            {path}
          </span>
          <span>{language}</span>
          <span>
            Ln {cursor.line}, Col {cursor.col}
          </span>
          <span className="hidden sm:inline">{lineCount} lines</span>
        </div>

        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded transition-colors hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
          style={{ color: copied ? 'var(--accent)' : 'var(--text-muted)' }}
        >
          {copied ? (
            <Check className="w-3 h-3" strokeWidth={1.5} aria-hidden="true" />
          ) : (
            <Copy className="w-3 h-3" strokeWidth={1.5} aria-hidden="true" />
          )}
          <span>{copied ? 'Copied' : 'Copy file'}</span>
        </button>
      </div>
    </div>
  );
}
