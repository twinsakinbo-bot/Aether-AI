'use client';

import { useMemo } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Code2,
  Eye,
  Play,
  Terminal,
  Trash2,
  Wrench,
} from 'lucide-react';
import { Markdown } from '@/components/gateway/Markdown';
import type { PreviewBundle, WorkspaceFile } from '@/lib/workspace/files';

export interface ConsoleEntry {
  id: string;
  level: 'log' | 'info' | 'warn' | 'error';
  text: string;
  time: string;
}

export function PreviewPane({
  bundle,
  runNonce,
  activeFile,
  activeTab,
  onTabChange,
  logs,
  onClearLogs,
  onRefresh,
  onQuickPrompt,
}: {
  bundle: PreviewBundle;
  runNonce: number;
  activeFile: WorkspaceFile | undefined;
  activeTab: 'preview' | 'console';
  onTabChange: (tab: 'preview' | 'console') => void;
  logs: ConsoleEntry[];
  onClearLogs: () => void;
  onRefresh: () => void;
  onQuickPrompt: (prompt: string) => void;
}) {
  const errorLogs = useMemo(() => logs.filter((l) => l.level === 'error'), [logs]);

  const jsonValidation = useMemo(() => {
    if (bundle.mode !== 'json' || !activeFile) return null;
    try {
      const parsed = JSON.parse(activeFile.content);
      return {
        valid: true,
        formatted: JSON.stringify(parsed, null, 2),
        error: null,
      };
    } catch (err: unknown) {
      return {
        valid: false,
        formatted: '',
        error: err instanceof Error ? err.message : 'Invalid JSON',
      };
    }
  }, [bundle.mode, activeFile]);

  return (
    <div
      className="flex-1 min-h-0 flex flex-col overflow-hidden"
      style={{ background: 'var(--bg-main)' }}
    >
      {/* Pane header */}
      <div
        className="h-9 px-3 border-b flex items-center justify-between gap-2 shrink-0"
        style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
      >
        <div className="flex items-center gap-1" role="tablist" aria-label="Workspace output">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'preview'}
            onClick={() => onTabChange('preview')}
            className="h-7 px-2.5 rounded-md inline-flex items-center gap-1.5 text-xs font-medium transition-colors"
            style={{
              background: activeTab === 'preview' ? 'var(--surface-raised)' : 'transparent',
              color: activeTab === 'preview' ? 'var(--text-primary)' : 'var(--text-muted)',
            }}
          >
            <Eye className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
            <span>Preview</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'console'}
            onClick={() => onTabChange('console')}
            className="h-7 px-2.5 rounded-md inline-flex items-center gap-1.5 text-xs font-medium transition-colors"
            style={{
              background: activeTab === 'console' ? 'var(--surface-raised)' : 'transparent',
              color: activeTab === 'console' ? 'var(--text-primary)' : 'var(--text-muted)',
            }}
          >
            <Terminal className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
            <span>Console</span>
            {logs.length > 0 && (
              <span
                className="px-1.5 py-0.5 rounded font-mono text-[10px] tabular-nums"
                style={{
                  background: errorLogs.length > 0 ? 'var(--danger-subtle)' : 'var(--surface-raised)',
                  color: errorLogs.length > 0 ? 'var(--danger)' : 'var(--text-secondary)',
                }}
              >
                {logs.length}
              </span>
            )}
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {(bundle.mode === 'html' || bundle.mode === 'js') && activeTab === 'preview' && (
            <button
              type="button"
              onClick={onRefresh}
              className="h-7 px-2 rounded-md inline-flex items-center gap-1 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors hover:bg-[var(--surface-raised)]"
              style={{ color: 'var(--text-secondary)' }}
              title="Re-run sandboxed preview"
            >
              <Play className="w-3 h-3 shrink-0" strokeWidth={1.5} aria-hidden="true" />
              <span>Re-run</span>
            </button>
          )}
          {activeTab === 'console' && logs.length > 0 && (
            <button
              type="button"
              onClick={onClearLogs}
              className="h-7 px-2 rounded-md inline-flex items-center gap-1 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors hover:bg-[var(--surface-raised)]"
              style={{ color: 'var(--text-muted)' }}
              title="Clear console output"
            >
              <Trash2 className="w-3 h-3 shrink-0" strokeWidth={1.5} aria-hidden="true" />
              <span>Clear</span>
            </button>
          )}
        </div>
      </div>

      {/* Content body */}
      {activeTab === 'preview' ? (
        bundle.mode === 'html' || bundle.mode === 'js' ? (
          <div className="flex-1 min-h-0 flex flex-col">
            <div
              className="px-3 py-1 border-b flex items-center justify-between gap-2 text-[11px] font-mono shrink-0"
              style={{
                borderColor: 'var(--border-subtle)',
                background: 'var(--bg-main)',
                color: 'var(--text-muted)',
              }}
            >
              <span className="truncate">
                Sandboxed {bundle.mode === 'html' ? 'DOM' : 'JS'} preview · {bundle.entryPath}
              </span>
              <span className="shrink-0">isolated origin</span>
            </div>
            <iframe
              key={`${bundle.entryPath}-${runNonce}`}
              title="Workspace live preview"
              sandbox="allow-scripts"
              srcDoc={bundle.html}
              className="flex-1 w-full h-full border-0"
              style={{ background: '#111113' }}
            />
          </div>
        ) : bundle.mode === 'markdown' && activeFile ? (
          <div className="flex-1 min-h-0 overflow-y-auto p-5">
            <Markdown content={activeFile.content} />
          </div>
        ) : bundle.mode === 'json' && jsonValidation ? (
          <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
            <div
              className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg border text-xs font-mono"
              style={{
                borderColor: jsonValidation.valid ? 'var(--border-color)' : 'var(--danger)',
                background: jsonValidation.valid ? 'var(--success-subtle)' : 'var(--danger-subtle)',
                color: jsonValidation.valid ? 'var(--success)' : 'var(--danger)',
              }}
            >
              {jsonValidation.valid ? (
                <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
              )}
              <span>{jsonValidation.valid ? 'Valid JSON' : jsonValidation.error}</span>
            </div>
            {jsonValidation.valid && (
              <pre
                className="p-3.5 rounded-xl border text-xs font-mono overflow-auto leading-relaxed"
                style={{
                  borderColor: 'var(--border-color)',
                  background: 'var(--bg-code)',
                  color: 'var(--text-primary)',
                }}
              >
                <code>{jsonValidation.formatted}</code>
              </pre>
            )}
          </div>
        ) : (
          <div className="flex-1 min-h-0 overflow-y-auto p-6 flex flex-col items-center justify-center text-center">
            <div
              className="w-10 h-10 rounded-xl border flex items-center justify-center mb-3"
              style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
            >
              <Code2 className="w-4 h-4" strokeWidth={1.5} style={{ color: 'var(--accent)' }} aria-hidden="true" />
            </div>
            <p className="text-sm font-medium mb-1" style={{ color: 'var(--text-primary)' }}>
              {activeFile ? `${activeFile.path} (${activeFile.language})` : 'No preview target'}
            </p>
            <p className="text-xs leading-relaxed max-w-sm mb-4" style={{ color: 'var(--text-muted)' }}>
              In-browser live execution runs HTML, CSS, JavaScript, Markdown, and JSON directly. Use the AI assistant to review, test, or convert this file.
            </p>
            {activeFile && (
              <div className="flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onQuickPrompt(
                      `Review ${activeFile.path} for potential bugs, edge cases, and type safety improvements, and return the improved file.`
                    )
                  }
                  className="btn btn-sm"
                >
                  Review for bugs
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onQuickPrompt(
                      `Write comprehensive unit tests for ${activeFile.path} in a new test file.`
                    )
                  }
                  className="btn btn-sm"
                >
                  Generate tests
                </button>
              </div>
            )}
          </div>
        )
      ) : (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {errorLogs.length > 0 && (
            <div
              className="px-3 py-2 border-b flex items-center justify-between gap-2 shrink-0"
              style={{
                borderColor: 'var(--border-color)',
                background: 'var(--danger-subtle)',
              }}
            >
              <span className="text-xs font-medium truncate" style={{ color: 'var(--danger)' }}>
                {errorLogs.length} runtime {errorLogs.length === 1 ? 'error' : 'errors'} detected
              </span>
              <button
                type="button"
                onClick={() =>
                  onQuickPrompt(
                    `Fix the following runtime error from my preview console and return the updated file(s):\n\n${errorLogs
                      .slice(-3)
                      .map((e) => e.text)
                      .join('\n')}`
                  )
                }
                className="btn btn-primary btn-sm shrink-0"
              >
                <Wrench className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                Fix with AI
              </button>
            </div>
          )}

          <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-1.5 font-mono text-xs">
            {logs.length === 0 ? (
              <p className="text-xs font-sans p-2" style={{ color: 'var(--text-muted)' }}>
                No console messages yet. Run an HTML/JS workspace to inspect console.log, warnings, and runtime errors here.
              </p>
            ) : (
              logs.map((entry) => {
                const color =
                  entry.level === 'error'
                    ? 'var(--danger)'
                    : entry.level === 'warn'
                      ? 'var(--warning)'
                      : entry.level === 'info'
                        ? 'var(--accent)'
                        : 'var(--text-primary)';
                return (
                  <div
                    key={entry.id}
                    className="rounded-lg border px-2.5 py-1.5 flex items-start gap-2.5"
                    style={{
                      borderColor:
                        entry.level === 'error'
                          ? 'color-mix(in srgb, var(--danger) 35%, transparent)'
                          : 'var(--border-subtle)',
                      background:
                        entry.level === 'error' ? 'var(--danger-subtle)' : 'var(--bg-surface)',
                    }}
                  >
                    <span
                      className="text-[10px] shrink-0 pt-0.5 tabular-nums"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {entry.time}
                    </span>
                    <span className="text-[10px] shrink-0 pt-0.5 font-medium" style={{ color }}>
                      {entry.level}
                    </span>
                    <pre
                      className="flex-1 min-w-0 whitespace-pre-wrap break-words m-0 leading-relaxed"
                      style={{ color: entry.level === 'error' ? 'var(--danger)' : 'var(--text-primary)' }}
                    >
                      {entry.text}
                    </pre>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
