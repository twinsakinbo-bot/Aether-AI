'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  ArrowUp,
  Check,
  ChevronDown,
  Code2,
  Columns2,
  Download,
  Eye,
  FileCode2,
  FilePlus2,
  FolderOpen,
  GitCompare,
  Layers,
  Loader2,
  MessageSquare,
  PanelRightClose,
  PanelRightOpen,
  Play,
  Plus,
  RotateCcw,
  Square,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { getSession } from '@/lib/supabase/client';
import { ModelSelectorModal } from '@/components/gateway/ModelSelectorModal';
import { VendorMark } from '@/components/gateway/VendorMark';
import { Markdown } from '@/components/gateway/Markdown';
import type { PlaygroundModel } from '@/components/gateway/PlaygroundClient';
import {
  WORKSPACE_TEMPLATES,
  buildPreviewDocument,
  cloneTemplateFiles,
  computeLineDiff,
  detectLanguage,
  estimateWorkspaceTokens,
  extractFileEdits,
  sanitizeFilePath,
  type ParsedCodeArtifact,
  type WorkspaceFile,
} from '@/lib/workspace/files';
import { CodeEditor, type DiffProposal } from './CodeEditor';
import { PreviewPane, type ConsoleEntry } from './PreviewPane';

const STORAGE_KEY = 'aether.workspace.project.v1';

interface WorkspaceChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  model?: string;
}

type DesktopLayout = 'split' | 'editor' | 'preview';
type MobileTab = 'files' | 'editor' | 'preview' | 'ai';

interface PersistedWorkspace {
  templateId: string;
  activePath: string;
  files: WorkspaceFile[];
}

function nowTimeStamp(): string {
  const d = new Date();
  return [d.getHours(), d.getMinutes(), d.getSeconds()]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
}

function parseCatalogApiModels(payload: unknown): PlaygroundModel[] {
  if (!payload || typeof payload !== 'object') return [];
  const list = (payload as { data?: unknown }).data;
  if (!Array.isArray(list)) return [];

  const out: PlaygroundModel[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as {
      id?: unknown;
      aether?: {
        name?: unknown;
        description?: unknown;
        vendor?: unknown;
        tier?: unknown;
        kind?: unknown;
        capabilities?: unknown;
        context_window?: unknown;
        max_output_tokens?: unknown;
        input_price_per_million?: unknown;
        output_price_per_million?: unknown;
        free?: unknown;
      };
    };
    const slug = typeof raw.id === 'string' ? raw.id.trim() : '';
    if (!slug || seen.has(slug)) continue;
    const kind = typeof raw.aether?.kind === 'string' ? raw.aether.kind.toLowerCase() : 'chat';
    if (kind !== 'chat' && kind !== 'other') continue;
    seen.add(slug);

    out.push({
      slug,
      displayName:
        typeof raw.aether?.name === 'string' && raw.aether.name.trim()
          ? raw.aether.name.trim()
          : slug,
      description:
        typeof raw.aether?.description === 'string' ? raw.aether.description : null,
      vendor: typeof raw.aether?.vendor === 'string' ? raw.aether.vendor : 'Aether',
      tier: typeof raw.aether?.tier === 'string' ? raw.aether.tier : 'balanced',
      isFree: Boolean(raw.aether?.free),
      contextWindow:
        typeof raw.aether?.context_window === 'number' ? raw.aether.context_window : 128_000,
      maxOutputTokens:
        typeof raw.aether?.max_output_tokens === 'number' ? raw.aether.max_output_tokens : 8_192,
      inputPricePerMillion:
        typeof raw.aether?.input_price_per_million === 'number'
          ? raw.aether.input_price_per_million
          : 0,
      outputPricePerMillion:
        typeof raw.aether?.output_price_per_million === 'number'
          ? raw.aether.output_price_per_million
          : 0,
      capabilities: Array.isArray(raw.aether?.capabilities)
        ? raw.aether.capabilities.filter((c): c is string => typeof c === 'string')
        : ['chat'],
      kind,
    });
  }
  return out;
}

export function CodingWorkspace({
  initialModels,
  catalogOnline = false,
}: {
  initialModels: PlaygroundModel[];
  catalogOnline?: boolean;
}) {
  const searchParams = useSearchParams();
  const initialTemplate = useMemo(() => cloneTemplateFiles('web-app'), []);

  // Live catalog models (SSR-seeded + refreshed cleanly from /api/v1/models when online)
  const [models, setModels] = useState<PlaygroundModel[]>(initialModels);
  const [selectedModel, setSelectedModel] = useState<string>(() => {
    const fromQuery = searchParams.get('model')?.trim();
    if (fromQuery) return fromQuery;
    const preferredFree = initialModels.find((m) => m.isFree);
    return preferredFree?.slug || initialModels[0]?.slug || 'auto';
  });
  const [modelModalOpen, setModelModalOpen] = useState(false);

  // Project files state
  const [templateId, setTemplateId] = useState<string>(initialTemplate.id);
  const [files, setFiles] = useState<WorkspaceFile[]>(initialTemplate.files);
  const [activePath, setActivePath] = useState<string>(initialTemplate.entryFile);
  const [undoSnapshot, setUndoSnapshot] = useState<WorkspaceFile[] | null>(null);
  const [creatingFile, setCreatingFile] = useState(false);
  const [newFileName, setNewFileName] = useState('');
  const [fileError, setFileError] = useState<string | null>(null);
  const [hydratedStorage, setHydratedStorage] = useState(false);

  // Layout & preview state
  const [desktopLayout, setDesktopLayout] = useState<DesktopLayout>('split');
  const [showAiPane, setShowAiPane] = useState(true);
  const [mobileTab, setMobileTab] = useState<MobileTab>('editor');
  const [outputTab, setOutputTab] = useState<'preview' | 'console'>('preview');
  const [runNonce, setRunNonce] = useState(1);
  const [consoleLogs, setConsoleLogs] = useState<ConsoleEntry[]>([]);
  const [diffProposal, setDiffProposal] = useState<DiffProposal | null>(null);
  const [appliedKeys, setAppliedKeys] = useState<Record<string, boolean>>({});
  const previewSessionRef = useRef(`ws-${Math.random().toString(36).slice(2, 10)}`);

  // AI coding assistant state
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [messages, setMessages] = useState<WorkspaceChatMessage[]>([]);
  const [prompt, setPrompt] = useState('');
  const [temperature, setTemperature] = useState(0.2);
  const [contextScope, setContextScope] = useState<'all' | 'active'>('all');
  const [streaming, setStreaming] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [sessionTokens, setSessionTokens] = useState(0);
  const [lastServedModel, setLastServedModel] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const activeFile = useMemo(
    () => files.find((f) => f.path === activePath) || files[0],
    [files, activePath]
  );

  const activeModelObj = useMemo(
    () => models.find((m) => m.slug === selectedModel) || null,
    [models, selectedModel]
  );

  const contextFiles = useMemo(() => {
    if (contextScope === 'active' && activeFile) return [activeFile];
    return files;
  }, [contextScope, activeFile, files]);

  const estimatedContextTokens = useMemo(
    () => estimateWorkspaceTokens(contextFiles),
    [contextFiles]
  );

  const previewBundle = useMemo(
    () => buildPreviewDocument(files, activeFile?.path || '', previewSessionRef.current),
    [files, activeFile?.path]
  );

  // Hydrate persisted workspace from localStorage once on mount
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PersistedWorkspace>;
        if (Array.isArray(parsed.files) && parsed.files.length > 0) {
          const valid = parsed.files.filter(
            (f): f is WorkspaceFile =>
              Boolean(f) &&
              typeof f.path === 'string' &&
              typeof f.content === 'string' &&
              Boolean(sanitizeFilePath(f.path))
          );
          if (valid.length > 0) {
            setFiles(
              valid.map((f) => ({
                path: sanitizeFilePath(f.path) || f.path,
                language: f.language || detectLanguage(f.path),
                content: f.content,
              }))
            );
            if (typeof parsed.templateId === 'string') setTemplateId(parsed.templateId);
            if (
              typeof parsed.activePath === 'string' &&
              valid.some((f) => f.path === parsed.activePath)
            ) {
              setActivePath(parsed.activePath);
            } else {
              setActivePath(valid[0].path);
            }
          }
        }
      }
    } catch {
      // Fall back to default template cleanly
    } finally {
      setHydratedStorage(true);
    }
  }, []);

  // Persist workspace code changes locally (never stores credentials or keys)
  useEffect(() => {
    if (!hydratedStorage) return;
    try {
      const payload: PersistedWorkspace = { templateId, activePath, files };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors
    }
  }, [hydratedStorage, templateId, activePath, files]);

  // Check Supabase auth status
  useEffect(() => {
    getSession()
      .then((session) => setSignedIn(Boolean(session?.access_token)))
      .catch(() => setSignedIn(false));
  }, []);

  // Refresh live models from /api/v1/models when catalog storage is online
  useEffect(() => {
    if (!catalogOnline) return;
    const controller = new AbortController();
    fetch('/api/v1/models', { cache: 'no-store', signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: unknown) => {
        const live = parseCatalogApiModels(body);
        if (live.length > 0) {
          setModels(live);
          setSelectedModel((current) => {
            if (current === 'auto') return current;
            if (live.some((m) => m.slug === current)) return current;
            return live.find((m) => m.isFree)?.slug || live[0].slug;
          });
        }
      })
      .catch(() => {
        // Keep SSR-loaded live catalog models
      });
    return () => controller.abort();
  }, [catalogOnline]);

  // Listen for postMessage console events from the sandboxed preview iframe
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const data = event.data as {
        source?: string;
        sessionId?: string;
        level?: string;
        text?: string;
      } | null;
      if (!data || data.source !== 'aether-workspace-preview') return;
      if (data.sessionId !== previewSessionRef.current) return;

      const level =
        data.level === 'error' ||
        data.level === 'warn' ||
        data.level === 'info' ||
        data.level === 'log'
          ? data.level
          : 'log';
      const text = typeof data.text === 'string' ? data.text.slice(0, 2000) : '';
      if (!text) return;

      setConsoleLogs((prev) => [
        ...prev.slice(-79),
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          level,
          text,
          time: nowTimeStamp(),
        },
      ]);
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, streaming]);

  const triggerRun = useCallback(() => {
    setConsoleLogs([]);
    setRunNonce((n) => n + 1);
  }, []);

  const handleSelectTemplate = (nextId: string) => {
    const tpl = cloneTemplateFiles(nextId);
    setTemplateId(tpl.id);
    setFiles(tpl.files);
    setActivePath(tpl.entryFile);
    setDiffProposal(null);
    setUndoSnapshot(null);
    setConsoleLogs([]);
    setRunNonce((n) => n + 1);
  };

  const handleUpdateActiveFile = (nextContent: string) => {
    if (!activeFile) return;
    setFiles((prev) =>
      prev.map((f) => (f.path === activeFile.path ? { ...f, content: nextContent } : f))
    );
  };

  const handleCreateFile = (e: React.FormEvent) => {
    e.preventDefault();
    setFileError(null);
    const clean = sanitizeFilePath(newFileName);
    if (!clean) {
      setFileError('Use a valid relative name like utils.js or src/helper.ts');
      return;
    }
    if (files.some((f) => f.path === clean)) {
      setFileError(`"${clean}" already exists.`);
      return;
    }
    const language = detectLanguage(clean);
    const created: WorkspaceFile = {
      path: clean,
      language,
      content: `// ${clean}\n`,
    };
    setFiles((prev) => [...prev, created]);
    setActivePath(clean);
    setNewFileName('');
    setCreatingFile(false);
    setMobileTab('editor');
  };

  const handleDeleteFile = (targetPath: string) => {
    if (files.length <= 1) return;
    setUndoSnapshot(files.map((f) => ({ ...f })));
    const remaining = files.filter((f) => f.path !== targetPath);
    setFiles(remaining);
    if (activePath === targetPath && remaining[0]) {
      setActivePath(remaining[0].path);
    }
    if (diffProposal?.path === targetPath) {
      setDiffProposal(null);
    }
  };

  const applyArtifacts = useCallback(
    (artifacts: ParsedCodeArtifact[], keyPrefix: string) => {
      if (artifacts.length === 0) return;
      setUndoSnapshot(files.map((f) => ({ ...f })));
      setFiles((prev) => {
        const next = prev.map((f) => ({ ...f }));
        for (const edit of artifacts) {
          const idx = next.findIndex((f) => f.path === edit.path);
          if (idx >= 0) {
            next[idx] = { ...next[idx], content: edit.content, language: edit.language };
          } else {
            next.push({
              path: edit.path,
              language: edit.language,
              content: edit.content,
            });
          }
        }
        return next;
      });
      setActivePath(artifacts[0].path);
      setDiffProposal(null);
      setAppliedKeys((prev) => {
        const copy = { ...prev };
        for (const edit of artifacts) {
          copy[`${keyPrefix}:${edit.path}`] = true;
        }
        return copy;
      });
      setConsoleLogs([]);
      setRunNonce((n) => n + 1);
    },
    [files]
  );

  const handleUndoApply = () => {
    if (!undoSnapshot) return;
    setFiles(undoSnapshot);
    if (!undoSnapshot.some((f) => f.path === activePath) && undoSnapshot[0]) {
      setActivePath(undoSnapshot[0].path);
    }
    setUndoSnapshot(null);
    setDiffProposal(null);
    setConsoleLogs([]);
    setRunNonce((n) => n + 1);
  };

  const handleExportProject = () => {
    const isHtmlProject = previewBundle.mode === 'html' && previewBundle.html;
    const blobContent = isHtmlProject
      ? previewBundle.html
      : JSON.stringify(
          {
            exportedFrom: 'Aether Code Workspace',
            exportedAt: new Date().toISOString(),
            files,
          },
          null,
          2
        );
    const filename = isHtmlProject ? 'aether-workspace-app.html' : 'aether-workspace-files.json';
    const mime = isHtmlProject ? 'text/html;charset=utf-8' : 'application/json;charset=utf-8';
    const blob = new Blob([blobContent], { type: mime });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const sendPrompt = async (overrideText?: string) => {
    const text = (overrideText ?? prompt).trim();
    if (!text || streaming) return;

    setShowAiPane(true);
    setMobileTab('ai');
    setChatError(null);
    setStreaming(true);

    const session = await getSession();
    if (!session?.access_token) {
      setSignedIn(false);
      setChatError('Sign in to send prompts to live Aether models.');
      setStreaming(false);
      return;
    }
    setSignedIn(true);

    const userMsg: WorkspaceChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: text,
    };
    const assistantId = `a-${Date.now() + 1}`;
    const nextHistory = [...messages, userMsg];

    if (!overrideText) setPrompt('');
    setMessages([...nextHistory, { id: assistantId, role: 'assistant', content: '' }]);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await fetch('/api/workspace', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          model: selectedModel,
          messages: nextHistory.map((m) => ({ role: m.role, content: m.content })),
          files: contextFiles,
          activeFile: activeFile?.path,
          consoleLogs: consoleLogs.slice(-8).map((l) => ({ level: l.level, text: l.text })),
          temperature,
        }),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        const errBody = await res.json().catch(() => ({}));
        setChatError(errBody?.error || `Request failed with status ${res.status}.`);
        setMessages(nextHistory);
        setStreaming(false);
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let replyText = '';
      let servedSlug = selectedModel;
      let turnTokens = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data: ')) continue;
          const payload = trimmed.slice(6);
          if (payload === '[DONE]') continue;

          try {
            const event = JSON.parse(payload) as {
              type?: string;
              content?: string;
              model?: string;
              totalTokens?: number;
              error?: string;
            };

            if (event.type === 'meta' && event.model) {
              servedSlug = event.model;
              setLastServedModel(event.model);
            } else if (event.type === 'text' && event.content) {
              replyText += event.content;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId ? { ...m, content: replyText, model: servedSlug } : m
                )
              );
            } else if (event.type === 'usage' && typeof event.totalTokens === 'number') {
              turnTokens = event.totalTokens;
            } else if (event.type === 'done') {
              if (event.model) {
                servedSlug = event.model;
                setLastServedModel(event.model);
              }
              const used =
                typeof event.totalTokens === 'number' && event.totalTokens > 0
                  ? event.totalTokens
                  : turnTokens;
              if (used > 0) setSessionTokens((prev) => prev + used);
            } else if (event.type === 'error') {
              setChatError(event.error || 'The model failed to finish this response.');
              if (!replyText) setMessages(nextHistory);
            }
          } catch {
            // Incomplete SSE chunk
          }
        }
      }
    } catch (err: unknown) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        setChatError(err instanceof Error ? err.message : 'The coding request failed.');
      }
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  };

  const stopStreaming = () => {
    abortRef.current?.abort();
    setStreaming(false);
  };

  const errorCount = useMemo(
    () => consoleLogs.filter((l) => l.level === 'error').length,
    [consoleLogs]
  );

  const selectedModelLabel =
    selectedModel === 'auto'
      ? 'Auto (Smart Router)'
      : activeModelObj?.displayName || selectedModel;

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* Top IDE Command Bar */}
      <div
        className="px-3 sm:px-4 py-2 border-b flex flex-wrap items-center justify-between gap-2 shrink-0"
        style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <div className="inline-flex items-center gap-1.5 text-xs font-medium shrink-0">
            <Code2 className="w-4 h-4" strokeWidth={1.5} style={{ color: 'var(--accent)' }} aria-hidden="true" />
            <span className="hidden sm:inline" style={{ color: 'var(--text-primary)' }}>
              Code workspace
            </span>
          </div>

          <span className="hidden sm:inline text-xs" style={{ color: 'var(--border-strong)' }}>
            /
          </span>

          <label htmlFor="workspace-template-select" className="sr-only">
            Workspace starter template
          </label>
          <select
            id="workspace-template-select"
            value={templateId}
            onChange={(e) => handleSelectTemplate(e.target.value)}
            className="h-8 rounded-lg border px-2 text-xs outline-none transition-colors focus:border-[var(--accent)] max-w-[168px] sm:max-w-[200px] truncate"
            style={{
              borderColor: 'var(--border-color)',
              background: 'var(--bg-main)',
              color: 'var(--text-primary)',
            }}
          >
            {WORKSPACE_TEMPLATES.map((tpl) => (
              <option key={tpl.id} value={tpl.id}>
                {tpl.name} ({tpl.badge})
              </option>
            ))}
          </select>

          {/* Live Model Selector */}
          <button
            type="button"
            onClick={() => setModelModalOpen(true)}
            className="h-8 px-2.5 rounded-lg border inline-flex items-center gap-1.5 text-xs font-medium transition-colors hover:border-[var(--border-strong)] max-w-[190px] sm:max-w-[260px]"
            style={{
              borderColor: 'var(--border-color)',
              background: 'var(--bg-main)',
              color: 'var(--text-primary)',
            }}
            title={`Active model: ${selectedModel}`}
          >
            {activeModelObj?.vendor ? (
              <VendorMark vendor={activeModelObj.vendor} size={14} />
            ) : (
              <Layers className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} style={{ color: 'var(--accent)' }} aria-hidden="true" />
            )}
            <span className="truncate">{selectedModelLabel}</span>
            {activeModelObj?.isFree && (
              <span
                className="hidden md:inline font-mono text-[10px] px-1.5 py-0.5 rounded shrink-0"
                style={{ background: 'var(--success-subtle)', color: 'var(--success)' }}
              >
                free
              </span>
            )}
            <ChevronDown className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
          </button>
        </div>

        {/* Right toolbar actions */}
        <div className="flex items-center gap-1.5 shrink-0">
          {(previewBundle.mode === 'html' || previewBundle.mode === 'js') && (
            <button
              type="button"
              onClick={() => {
                triggerRun();
                setMobileTab('preview');
              }}
              className="btn btn-primary btn-sm"
              title="Run code in sandboxed preview (Ctrl/Cmd + Enter)"
            >
              <Play className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
              <span>Run</span>
            </button>
          )}

          {/* Desktop layout switcher */}
          <div
            className="hidden lg:inline-flex items-center rounded-lg border p-0.5"
            style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}
            role="group"
            aria-label="Workspace layout"
          >
            {(
              [
                { id: 'editor', label: 'Code', icon: Code2 },
                { id: 'split', label: 'Split', icon: Columns2 },
                { id: 'preview', label: 'Preview', icon: Eye },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const active = desktopLayout === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDesktopLayout(opt.id)}
                  className="h-7 px-2 rounded-md inline-flex items-center gap-1 text-[11px] font-medium transition-colors"
                  style={{
                    background: active ? 'var(--surface-raised)' : 'transparent',
                    color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                  }}
                >
                  <Icon className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>

          <span className="hidden sm:inline-flex">
            <button
              type="button"
              onClick={handleExportProject}
              className="btn btn-sm"
              title="Export project files"
            >
              <Download className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
              <span className="hidden xl:inline">Export</span>
            </button>
          </span>

          <span className="hidden md:inline-flex">
            <button
              type="button"
              onClick={() => handleSelectTemplate(templateId)}
              className="btn btn-sm"
              title="Reset workspace to starter template"
            >
              <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
            </button>
          </span>

          <span className="hidden lg:inline-flex">
            <button
              type="button"
              onClick={() => setShowAiPane((v) => !v)}
              className="btn btn-sm"
              title={showAiPane ? 'Hide AI assistant panel' : 'Show AI assistant panel'}
            >
              {showAiPane ? (
                <PanelRightClose className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
              ) : (
                <PanelRightOpen className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
              )}
              <span>AI</span>
            </button>
          </span>
        </div>
      </div>

      {/* Mobile / Tablet Pane Switcher */}
      <div
        className="lg:hidden grid grid-cols-4 border-b shrink-0"
        style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
        role="tablist"
        aria-label="Workspace panels"
      >
        {(
          [
            { id: 'files', label: `Files (${files.length})`, icon: FolderOpen },
            { id: 'editor', label: 'Code', icon: Code2 },
            {
              id: 'preview',
              label: errorCount > 0 ? `Preview (${errorCount})` : 'Preview',
              icon: Eye,
            },
            { id: 'ai', label: 'AI', icon: MessageSquare },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = mobileTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setMobileTab(tab.id)}
              className="h-10 inline-flex items-center justify-center gap-1.5 text-xs font-medium border-b-2 transition-colors"
              style={{
                borderColor: active ? 'var(--accent)' : 'transparent',
                color: active ? 'var(--text-primary)' : 'var(--text-muted)',
              }}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Main 3-Pane Workspace Body */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Pane 1: File Explorer */}
        <aside
          aria-label="Workspace files"
          className={`${
            mobileTab === 'files' ? 'flex w-full' : 'hidden'
          } lg:flex lg:w-44 xl:w-48 shrink-0 flex-col border-r overflow-hidden`}
          style={{ borderColor: 'var(--border-color)', background: 'var(--bg-sidebar)' }}
        >
          <div
            className="h-9 px-3 border-b flex items-center justify-between gap-2 shrink-0"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Explorer
            </span>
            <button
              type="button"
              onClick={() => {
                setCreatingFile((v) => !v);
                setFileError(null);
              }}
              className="h-6 px-1.5 rounded-md inline-flex items-center gap-1 text-[11px] font-medium transition-colors hover:bg-[var(--surface-raised)]"
              style={{ color: 'var(--text-secondary)' }}
              aria-label="New file"
              title="Create new workspace file"
            >
              <FilePlus2 className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
              <span>New</span>
            </button>
          </div>

          {creatingFile && (
            <form
              onSubmit={handleCreateFile}
              className="p-2.5 border-b space-y-1.5"
              style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-surface)' }}
            >
              <input
                type="text"
                value={newFileName}
                onChange={(e) => setNewFileName(e.target.value)}
                placeholder="e.g. helper.js"
                autoFocus
                className="w-full h-7 rounded-md border px-2 text-xs font-mono outline-none focus:border-[var(--accent)]"
                style={{
                  borderColor: 'var(--border-color)',
                  background: 'var(--bg-main)',
                  color: 'var(--text-primary)',
                }}
              />
              {fileError && (
                <p className="text-[11px]" style={{ color: 'var(--danger)' }}>
                  {fileError}
                </p>
              )}
              <div className="flex items-center justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setCreatingFile(false);
                    setNewFileName('');
                    setFileError(null);
                  }}
                  className="h-6 px-2 rounded text-[11px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary h-6 px-2 text-[11px]">
                  <Plus className="w-3 h-3" strokeWidth={1.5} aria-hidden="true" />
                  Add
                </button>
              </div>
            </form>
          )}

          <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-0.5">
            {files.map((file) => {
              const active = file.path === activeFile?.path;
              return (
                <div
                  key={file.path}
                  className="group flex items-center justify-between gap-1 rounded-lg px-2 py-1.5 text-xs transition-colors"
                  style={{
                    background: active ? 'var(--surface-raised)' : 'transparent',
                    color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActivePath(file.path);
                      setDiffProposal(null);
                      setMobileTab('editor');
                    }}
                    className="flex-1 min-w-0 flex items-center gap-2 text-left"
                  >
                    <FileCode2
                      className="w-3.5 h-3.5 shrink-0"
                      strokeWidth={1.5}
                      style={{ color: active ? 'var(--accent)' : 'var(--text-muted)' }}
                      aria-hidden="true"
                    />
                    <span className="font-mono text-[12px] truncate">{file.path}</span>
                  </button>

                  {files.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleDeleteFile(file.path)}
                      className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded transition-opacity hover:text-[var(--danger)]"
                      style={{ color: 'var(--text-muted)' }}
                      aria-label={`Delete ${file.path}`}
                      title={`Delete ${file.path}`}
                    >
                      <Trash2 className="w-3 h-3" strokeWidth={1.5} aria-hidden="true" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Context budget & scope card */}
          <div
            className="p-3 border-t space-y-2 shrink-0"
            style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-surface)' }}
          >
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
                AI context
              </span>
              <span className="font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                ~{estimatedContextTokens.toLocaleString()} tok
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                onClick={() => setContextScope('all')}
                className="h-7 rounded-md border text-[11px] font-medium transition-colors"
                style={{
                  borderColor: contextScope === 'all' ? 'var(--accent)' : 'var(--border-color)',
                  background: contextScope === 'all' ? 'var(--accent-subtle)' : 'var(--bg-main)',
                  color: contextScope === 'all' ? 'var(--accent)' : 'var(--text-secondary)',
                }}
              >
                All ({files.length})
              </button>
              <button
                type="button"
                onClick={() => setContextScope('active')}
                className="h-7 rounded-md border text-[11px] font-medium transition-colors"
                style={{
                  borderColor: contextScope === 'active' ? 'var(--accent)' : 'var(--border-color)',
                  background: contextScope === 'active' ? 'var(--accent-subtle)' : 'var(--bg-main)',
                  color: contextScope === 'active' ? 'var(--accent)' : 'var(--text-secondary)',
                }}
              >
                Active
              </button>
            </div>
          </div>
        </aside>

        {/* Pane 2: Editor + Live Preview / Console */}
        <section
          aria-label="Code editor and preview"
          className={`${
            mobileTab === 'editor' || mobileTab === 'preview' ? 'flex' : 'hidden'
          } lg:flex flex-1 min-w-0 min-h-0 flex-col overflow-hidden`}
        >
          {/* Open File Tabs + Quick AI Code Actions */}
          <div
            className={`${
              mobileTab === 'preview' ? 'hidden lg:flex' : 'flex'
            } items-center justify-between gap-2 px-2 border-b shrink-0 overflow-x-auto no-scrollbar`}
            style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
          >
            <div className="flex items-center gap-0.5 min-w-0">
              {files.map((file) => {
                const active = file.path === activeFile?.path;
                return (
                  <button
                    key={file.path}
                    type="button"
                    onClick={() => {
                      setActivePath(file.path);
                      setDiffProposal(null);
                    }}
                    className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-mono border-b-2 whitespace-nowrap transition-colors shrink-0"
                    style={{
                      borderColor: active ? 'var(--accent)' : 'transparent',
                      color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                      background: active ? 'var(--bg-code)' : 'transparent',
                    }}
                  >
                    <span>{file.path}</span>
                  </button>
                );
              })}
            </div>

            {activeFile && (
              <div className="hidden xl:flex items-center gap-1 shrink-0 py-1">
                {(
                  [
                    {
                      label: 'Explain',
                      text: `Explain clearly how ${activeFile.path} works, including key functions and data flow.`,
                    },
                    {
                      label: 'Refactor',
                      text: `Refactor ${activeFile.path} to make it cleaner, more readable, and resilient while preserving all behavior. Return the updated file.`,
                    },
                    {
                      label: 'Find bugs',
                      text: `Inspect ${activeFile.path} and related workspace files for bugs or edge cases, and return fixed file(s).`,
                    },
                  ] as const
                ).map((action) => (
                  <button
                    key={action.label}
                    type="button"
                    onClick={() => void sendPrompt(action.text)}
                    disabled={streaming}
                    className="h-6 px-2 rounded-md border text-[11px] font-medium transition-colors hover:border-[var(--border-strong)]"
                    style={{
                      borderColor: 'var(--border-color)',
                      background: 'var(--bg-main)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {action.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Split Editor + Preview Area */}
          <div className="flex-1 min-h-0 flex flex-col 2xl:flex-row overflow-hidden">
            {/* Code Editor surface */}
            <div
              className={`${
                mobileTab === 'editor' ? 'flex flex-1' : 'hidden'
              } ${
                desktopLayout === 'preview'
                  ? 'lg:hidden'
                  : desktopLayout === 'editor'
                    ? 'lg:flex lg:flex-1'
                    : 'lg:flex lg:flex-1 lg:border-b 2xl:border-b-0 2xl:border-r'
              } min-w-0 min-h-0 flex-col overflow-hidden`}
              style={{ borderColor: 'var(--border-color)' }}
            >
              {activeFile && (
                <CodeEditor
                  path={activeFile.path}
                  language={activeFile.language}
                  value={activeFile.content}
                  onChange={handleUpdateActiveFile}
                  onRun={triggerRun}
                  diffProposal={diffProposal}
                  onAcceptDiff={() => {
                    if (!diffProposal) return;
                    applyArtifacts(
                      [
                        {
                          path: diffProposal.path,
                          language: detectLanguage(diffProposal.path),
                          content: diffProposal.content,
                          isNew: diffProposal.isNew,
                          inferredFromActive: false,
                        },
                      ],
                      'diff'
                    );
                  }}
                  onDismissDiff={() => setDiffProposal(null)}
                />
              )}
            </div>

            {/* Sandboxed Preview & Console surface */}
            <div
              className={`${
                mobileTab === 'preview' ? 'flex flex-1' : 'hidden'
              } ${
                desktopLayout === 'editor'
                  ? 'lg:hidden'
                  : desktopLayout === 'preview'
                    ? 'lg:flex lg:flex-1'
                    : 'lg:flex lg:h-[46%] 2xl:h-auto 2xl:w-[46%]'
              } min-w-0 min-h-0 flex-col overflow-hidden`}
            >
              <PreviewPane
                bundle={previewBundle}
                runNonce={runNonce}
                activeFile={activeFile}
                activeTab={outputTab}
                onTabChange={setOutputTab}
                logs={consoleLogs}
                onClearLogs={() => setConsoleLogs([])}
                onRefresh={triggerRun}
                onQuickPrompt={(q) => void sendPrompt(q)}
              />
            </div>
          </div>
        </section>

        {/* Pane 3: AI Coding Assistant */}
        <aside
          aria-label="AI coding assistant"
          className={`${
            mobileTab === 'ai' ? 'flex w-full' : 'hidden'
          } ${
            showAiPane ? 'lg:flex' : 'lg:hidden'
          } lg:w-[340px] xl:w-[370px] shrink-0 flex-col border-l overflow-hidden`}
          style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
        >
          {/* Assistant Header */}
          <div
            className="h-9 px-3 border-b flex items-center justify-between gap-2 shrink-0"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                AI Assistant
              </span>
              <span
                className="text-[11px] font-mono truncate max-w-[140px]"
                style={{ color: 'var(--text-muted)' }}
                title={lastServedModel || selectedModel}
              >
                {lastServedModel || selectedModel}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {sessionTokens > 0 && (
                <span
                  className="text-[11px] font-mono tabular-nums"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {sessionTokens.toLocaleString()} tok
                </span>
              )}
              {undoSnapshot && (
                <button
                  type="button"
                  onClick={handleUndoApply}
                  className="h-6 px-2 rounded-md border inline-flex items-center gap-1 text-[11px] font-medium transition-colors hover:bg-[var(--surface-raised)]"
                  style={{ borderColor: 'var(--border-color)', color: 'var(--text-secondary)' }}
                  title="Undo last applied AI file edit"
                >
                  <Undo2 className="w-3 h-3" strokeWidth={1.5} aria-hidden="true" />
                  <span>Undo</span>
                </button>
              )}
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setMessages([]);
                    setChatError(null);
                  }}
                  className="p-1 rounded transition-colors hover:bg-[var(--surface-raised)]"
                  style={{ color: 'var(--text-muted)' }}
                  title="Clear assistant conversation"
                  aria-label="Clear assistant conversation"
                >
                  <X className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {/* Signed-out notice (non-blocking — preview & editor remain open) */}
          {signedIn === false && (
            <div
              className="px-3.5 py-2.5 border-b flex items-center justify-between gap-2 text-xs shrink-0"
              style={{
                borderColor: 'var(--border-subtle)',
                background: 'var(--accent-subtle)',
              }}
            >
              <span style={{ color: 'var(--text-primary)' }}>
                Sign in to stream code with {models.length > 0 ? `${models.length} live models` : 'Aether models'}.
              </span>
              <Link
                href="/login?next=/code"
                className="btn btn-primary btn-sm shrink-0"
              >
                Sign in
              </Link>
            </div>
          )}

          {/* Chat Thread */}
          <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-4">
            {messages.length === 0 ? (
              <div className="space-y-4 pt-2">
                <div>
                  <p className="text-sm font-medium mb-1" style={{ color: 'var(--text-primary)' }}>
                    Build with any live Aether model
                  </p>
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                    Your active workspace files are automatically attached. Ask the model to add features, fix errors, or scaffold new files, then review diffs and apply changes in one click.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <p className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                    Quick prompts
                  </p>
                  {(
                    previewBundle.mode === 'html'
                      ? [
                          'Add a dark/light theme toggle and a copy-summary button to this web app.',
                          'Add a comparison table showing costs across 1K, 100K, and 1M requests.',
                          'Add keyboard shortcuts and input validation to app.js.',
                        ]
                      : previewBundle.mode === 'js'
                        ? [
                            'Add percentile calculations (p50, p90, p99) to utils.js and print a formatted report.',
                            'Write edge-case tests in main.js for empty and failing telemetry arrays.',
                          ]
                        : [
                            `Refactor ${activeFile?.path || 'this file'} for cleaner error handling and types.`,
                            `Add unit tests covering the core functions in ${activeFile?.path || 'this project'}.`,
                          ]
                  ).map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      onClick={() => void sendPrompt(suggestion)}
                      className="w-full text-left rounded-xl border px-3 py-2 text-xs leading-relaxed transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-raised)]"
                      style={{
                        borderColor: 'var(--border-color)',
                        background: 'var(--bg-main)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => {
                const edits =
                  msg.role === 'assistant' && !streaming
                    ? extractFileEdits(msg.content, files, activeFile?.path)
                    : [];

                return (
                  <div key={msg.id} className="space-y-2">
                    <div
                      className="rounded-xl border px-3.5 py-2.5 text-xs"
                      style={{
                        borderColor:
                          msg.role === 'user' ? 'var(--border-color)' : 'var(--border-subtle)',
                        background:
                          msg.role === 'user' ? 'var(--user-bubble)' : 'var(--bg-main)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span
                          className="text-[11px] font-medium"
                          style={{
                            color: msg.role === 'user' ? 'var(--text-primary)' : 'var(--accent)',
                          }}
                        >
                          {msg.role === 'user' ? 'You' : msg.model || selectedModel}
                        </span>
                      </div>

                      {msg.role === 'user' ? (
                        <p
                          className="whitespace-pre-wrap leading-relaxed"
                          style={{ color: 'var(--user-text)' }}
                        >
                          {msg.content}
                        </p>
                      ) : (
                        <Markdown
                          content={msg.content}
                          streaming={
                            streaming && msg.id === messages[messages.length - 1]?.id
                          }
                        />
                      )}
                    </div>

                    {/* Extracted Applyable File Edits */}
                    {edits.length > 0 && (
                      <div
                        className="rounded-xl border p-2.5 space-y-2"
                        style={{
                          borderColor: 'var(--border-color)',
                          background: 'var(--bg-main)',
                        }}
                      >
                        <div className="flex items-center justify-between gap-2 px-1">
                          <span className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                            {edits.length} {edits.length === 1 ? 'file update' : 'file updates'} ready
                          </span>
                          {edits.length > 1 && (
                            <button
                              type="button"
                              onClick={() => applyArtifacts(edits, msg.id)}
                              className="h-6 px-2 rounded-md text-[11px] font-medium transition-colors"
                              style={{
                                background: 'var(--accent)',
                                color: 'var(--accent-contrast)',
                              }}
                            >
                              Apply all ({edits.length})
                            </button>
                          )}
                        </div>

                        {edits.map((edit) => {
                          const existing = files.find((f) => f.path === edit.path);
                          const delta = computeLineDiff(existing?.content || '', edit.content);
                          const isApplied = Boolean(appliedKeys[`${msg.id}:${edit.path}`]);

                          return (
                            <div
                              key={edit.path}
                              className="rounded-lg border px-2.5 py-2 flex items-center justify-between gap-2"
                              style={{
                                borderColor: 'var(--border-subtle)',
                                background: 'var(--bg-surface)',
                              }}
                            >
                              <div className="min-w-0">
                                <p
                                  className="font-mono text-xs truncate"
                                  style={{ color: 'var(--text-primary)' }}
                                >
                                  {edit.path}
                                </p>
                                <p className="text-[11px] font-mono tabular-nums mt-0.5 flex items-center gap-2">
                                  {edit.isNew ? (
                                    <span style={{ color: 'var(--accent)' }}>New file</span>
                                  ) : (
                                    <>
                                      <span style={{ color: 'var(--success)' }}>+{delta.added}</span>
                                      <span style={{ color: 'var(--danger)' }}>-{delta.removed}</span>
                                    </>
                                  )}
                                </p>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (existing) setActivePath(existing.path);
                                    setDiffProposal({
                                      path: edit.path,
                                      content: edit.content,
                                      isNew: edit.isNew,
                                    });
                                    setDesktopLayout((prev) =>
                                      prev === 'preview' ? 'split' : prev
                                    );
                                    setMobileTab('editor');
                                  }}
                                  className="h-7 px-2 rounded-md border inline-flex items-center gap-1 text-[11px] font-medium transition-colors hover:bg-[var(--surface-raised)]"
                                  style={{
                                    borderColor: 'var(--border-color)',
                                    color: 'var(--text-secondary)',
                                  }}
                                >
                                  <GitCompare className="w-3 h-3" strokeWidth={1.5} aria-hidden="true" />
                                  <span>Diff</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => applyArtifacts([edit], msg.id)}
                                  className="h-7 px-2.5 rounded-md inline-flex items-center gap-1 text-[11px] font-medium transition-colors"
                                  style={{
                                    background: isApplied
                                      ? 'var(--success-subtle)'
                                      : 'var(--accent-subtle)',
                                    color: isApplied ? 'var(--success)' : 'var(--accent)',
                                  }}
                                >
                                  {isApplied && (
                                    <Check className="w-3 h-3" strokeWidth={1.5} aria-hidden="true" />
                                  )}
                                  <span>{isApplied ? 'Applied' : 'Apply'}</span>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Error banner */}
          {chatError && (
            <div
              className="mx-3 mb-2 rounded-lg border px-3 py-2 flex items-start gap-2 text-xs shrink-0"
              style={{
                borderColor: 'color-mix(in srgb, var(--danger) 35%, transparent)',
                background: 'var(--danger-subtle)',
                color: 'var(--text-primary)',
              }}
              role="alert"
            >
              <AlertCircle
                className="w-4 h-4 shrink-0 mt-0.5"
                strokeWidth={1.5}
                style={{ color: 'var(--danger)' }}
                aria-hidden="true"
              />
              <span className="flex-1 min-w-0 leading-snug">{chatError}</span>
              <button
                type="button"
                onClick={() => setChatError(null)}
                style={{ color: 'var(--text-muted)' }}
                aria-label="Dismiss error"
              >
                <X className="w-3.5 h-3.5" strokeWidth={1.5} />
              </button>
            </div>
          )}

          {/* Prompt Composer */}
          <div
            className="p-3 border-t shrink-0 space-y-2"
            style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
          >
            <div
              className="rounded-xl border p-2.5 transition-colors focus-within:border-[var(--accent)]"
              style={{
                borderColor: 'var(--composer-border)',
                background: 'var(--composer-bg)',
              }}
            >
              <label htmlFor="workspace-ai-prompt" className="sr-only">
                Ask the AI coding model
              </label>
              <textarea
                id="workspace-ai-prompt"
                rows={3}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void sendPrompt();
                  }
                }}
                placeholder="Ask the model to edit files, add features, or debug errors..."
                className="w-full resize-none bg-transparent text-xs leading-relaxed outline-none"
                style={{ color: 'var(--text-primary)' }}
              />

              <div className="flex items-center justify-between gap-2 pt-2 border-t mt-1.5" style={{ borderColor: 'var(--border-subtle)' }}>
                <div className="flex items-center gap-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  <label htmlFor="workspace-temp" className="sr-only">
                    Temperature
                  </label>
                  <select
                    id="workspace-temp"
                    value={String(temperature)}
                    onChange={(e) => setTemperature(parseFloat(e.target.value))}
                    className="h-6 rounded border px-1.5 font-mono text-[11px] bg-transparent outline-none"
                    style={{ borderColor: 'var(--border-color)', color: 'var(--text-secondary)' }}
                    title="Sampling temperature"
                  >
                    <option value="0">temp 0.0</option>
                    <option value="0.2">temp 0.2</option>
                    <option value="0.6">temp 0.6</option>
                  </select>
                  <span className="font-mono truncate max-w-[125px]">
                    {contextScope === 'all' ? `${files.length} files attached` : activeFile?.path}
                  </span>
                </div>

                {streaming ? (
                  <button
                    type="button"
                    onClick={stopStreaming}
                    className="h-7 px-2.5 rounded-lg inline-flex items-center gap-1 text-xs font-medium"
                    style={{ background: 'var(--danger-subtle)', color: 'var(--danger)' }}
                  >
                    <Square className="w-3 h-3" strokeWidth={1.5} aria-hidden="true" />
                    <span>Stop</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void sendPrompt()}
                    disabled={!prompt.trim()}
                    className="btn btn-primary h-7 px-2.5 text-xs"
                  >
                    {streaming ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.5} aria-hidden="true" />
                    ) : (
                      <ArrowUp className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                    )}
                    <span>Send</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </aside>
      </div>

      {/* Live Model Selector Modal */}
      <ModelSelectorModal
        open={modelModalOpen}
        models={models}
        selectedSlug={selectedModel}
        allowAuto
        onSelect={(slug) => {
          setSelectedModel(slug);
          setModelModalOpen(false);
        }}
        onClose={() => setModelModalOpen(false)}
      />
    </div>
  );
}
