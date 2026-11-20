'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  Check,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  Terminal,
} from 'lucide-react';

export interface LiveCatalogModel {
  slug: string;
  name: string;
  vendor: string;
  kind: string;
  isFree: boolean;
  contextWindow: number;
}

type RunnerMode = 'models' | 'chat' | 'messages';
type LeftTab = 'body' | 'curl';

interface RunnerResult {
  status: number;
  statusText: string;
  ok: boolean;
  latencyMs: number;
  headers: Array<{ key: string; value: string }>;
  bodyText: string;
  firstModelId: string | null;
}

export function parseLiveModelsPayload(payload: unknown): LiveCatalogModel[] {
  if (!payload || typeof payload !== 'object') return [];
  const list = (payload as { data?: unknown }).data;
  if (!Array.isArray(list)) return [];

  const parsed: LiveCatalogModel[] = [];
  const seen = new Set<string>();

  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as {
      id?: unknown;
      aether?: {
        name?: unknown;
        vendor?: unknown;
        kind?: unknown;
        free?: unknown;
        context_window?: unknown;
      };
    };
    const slug = typeof raw.id === 'string' ? raw.id.trim() : '';
    const slugLower = slug.toLowerCase();
    if (!slug || slugLower === 'auto' || slugLower === 'aether-auto' || seen.has(slug)) continue;
    seen.add(slug);

    const meta = raw.aether;
    parsed.push({
      slug,
      name: typeof meta?.name === 'string' && meta.name.trim() ? meta.name.trim() : slug,
      vendor: typeof meta?.vendor === 'string' ? meta.vendor.trim() : '',
      kind: typeof meta?.kind === 'string' && meta.kind.trim() ? meta.kind.trim() : 'chat',
      isFree: Boolean(meta?.free),
      contextWindow: typeof meta?.context_window === 'number' && Number.isFinite(meta.context_window) ? meta.context_window : 0,
    });
  }

  const chatOnly = parsed.filter((m) => m.kind === 'chat');
  const pool = chatOnly.length > 0 ? chatOnly : parsed;
  const free = pool.filter((m) => m.isFree);
  const metered = pool.filter((m) => !m.isFree);
  return [...free, ...metered];
}

function buildDefaultChatPayload(model: string) {
  return JSON.stringify(
    {
      model,
      messages: [
        { role: 'system', content: 'Respond cleanly in under two sentences.' },
        { role: 'user', content: 'Explain why an LLM gateway deduplicates models across providers.' },
      ],
      temperature: 0.3,
      max_tokens: 180,
    },
    null,
    2
  );
}

function buildDefaultMessagesPayload(model: string) {
  return JSON.stringify(
    {
      model,
      max_tokens: 180,
      system: 'Respond cleanly in under two sentences.',
      messages: [
        { role: 'user', content: 'Explain the benefit of native OpenAI and Anthropic wire compatibility.' },
      ],
    },
    null,
    2
  );
}

const ENDPOINT_META: Record<
  RunnerMode,
  { method: 'GET' | 'POST'; path: string; label: string; note: string }
> = {
  models: {
    method: 'GET',
    path: '/api/v1/models',
    label: 'List models',
    note: 'Returns published gateway slugs, context lengths, capabilities, and pricing. Works with zero API key.',
  },
  chat: {
    method: 'POST',
    path: '/api/v1/chat/completions',
    label: 'Chat completions',
    note: 'OpenAI-compatible request envelope sent via Authorization Bearer header.',
  },
  messages: {
    method: 'POST',
    path: '/api/v1/messages',
    label: 'Anthropic messages',
    note: 'Anthropic Messages v1 request envelope sent via x-api-key header.',
  },
};

export function DocsTryIt({
  siteUrl,
  initialModels = [],
  catalogOnline = false,
}: {
  siteUrl: string;
  initialModels?: LiveCatalogModel[];
  catalogOnline?: boolean;
}) {
  const [mode, setMode] = useState<RunnerMode>('models');
  const [leftTab, setLeftTab] = useState<LeftTab>('body');

  // Strictly kept in React memory; never written to storage or URL parameters.
  const [apiKey, setApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);

  const [catalogModels, setCatalogModels] = useState<LiveCatalogModel[]>(initialModels);
  const [syncingCatalog, setSyncingCatalog] = useState(false);

  const initialDefaultSlug = initialModels[0]?.slug || 'auto';
  const [selectedModel, setSelectedModel] = useState(initialDefaultSlug);
  const [chatBody, setChatBody] = useState(() => buildDefaultChatPayload(initialDefaultSlug));
  const [messagesBody, setMessagesBody] = useState(() =>
    buildDefaultMessagesPayload(initialDefaultSlug)
  );
  const userTouchedModelRef = useRef(false);
  const selectedModelRef = useRef(initialDefaultSlug);

  const [running, setRunning] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [result, setResult] = useState<RunnerResult | null>(null);
  const [copiedCurl, setCopiedCurl] = useState(false);
  const [copiedResponse, setCopiedResponse] = useState(false);

  const activeMeta = ENDPOINT_META[mode];
  const activeBody = mode === 'chat' ? chatBody : mode === 'messages' ? messagesBody : '';

  const jsonValidationError = useMemo(() => {
    if (mode === 'models') return null;
    try {
      JSON.parse(activeBody);
      return null;
    } catch (err: unknown) {
      return err instanceof Error ? err.message : 'Invalid JSON payload.';
    }
  }, [mode, activeBody]);

  const modelChoices = useMemo(() => {
    const liveSlugs = catalogModels.map((m) => m.slug).slice(0, 5);
    return Array.from(new Set([...liveSlugs, 'auto']));
  }, [catalogModels]);

  const activeModelSlug = useMemo(() => {
    if (mode === 'models') return selectedModel;
    try {
      const parsed = JSON.parse(activeBody) as Record<string, unknown>;
      if (typeof parsed.model === 'string' && parsed.model.trim()) {
        return parsed.model.trim();
      }
    } catch {
      // Preserve last valid selection while editing incomplete JSON
    }
    return selectedModel;
  }, [activeBody, mode, selectedModel]);

  const applySlugToBodies = useCallback((slug: string) => {
    selectedModelRef.current = slug;
    setSelectedModel(slug);
    setChatBody((prev) => {
      try {
        const parsed = JSON.parse(prev) as Record<string, unknown>;
        parsed.model = slug;
        return JSON.stringify(parsed, null, 2);
      } catch {
        return buildDefaultChatPayload(slug);
      }
    });
    setMessagesBody((prev) => {
      try {
        const parsed = JSON.parse(prev) as Record<string, unknown>;
        parsed.model = slug;
        return JSON.stringify(parsed, null, 2);
      } catch {
        return buildDefaultMessagesPayload(slug);
      }
    });
  }, []);

  const syncLiveCatalog = useCallback(
    async (options?: { reportErrors?: boolean; signal?: AbortSignal }) => {
      setSyncingCatalog(true);
      if (options?.reportErrors) setRequestError(null);
      try {
        const response = await fetch('/api/v1/models', {
          cache: 'no-store',
          signal: options?.signal,
        });
        const raw = await response.text();
        if (!response.ok) {
          if (options?.reportErrors) {
            setRequestError(`Live catalogue sync returned HTTP ${response.status}.`);
          }
          return;
        }
        const parsedModels = parseLiveModelsPayload(JSON.parse(raw));
        if (parsedModels.length > 0) {
          setCatalogModels(parsedModels);
          const knownSlugs = new Set(parsedModels.map((m) => m.slug));
          const current = selectedModelRef.current;
          const shouldSwitchToLive =
            !userTouchedModelRef.current ||
            (current !== 'auto' && !knownSlugs.has(current));
          if (shouldSwitchToLive) {
            applySlugToBodies(parsedModels[0].slug);
          }
        }
      } catch (err: unknown) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        if (options?.reportErrors) {
          setRequestError('Could not load models from /api/v1/models.');
        }
      } finally {
        setSyncingCatalog(false);
      }
    },
    [applySlugToBodies]
  );

  useEffect(() => {
    if (!catalogOnline) return;
    const controller = new AbortController();
    void syncLiveCatalog({ reportErrors: false, signal: controller.signal });
    return () => controller.abort();
  }, [catalogOnline, syncLiveCatalog]);

  const setActiveBody = (next: string) => {
    userTouchedModelRef.current = true;
    if (mode === 'chat') setChatBody(next);
    if (mode === 'messages') setMessagesBody(next);
  };

  const applyModelToPayload = (slug: string) => {
    userTouchedModelRef.current = true;
    applySlugToBodies(slug);
    if (mode === 'models') {
      setMode('chat');
    }
  };

  const handleReset = () => {
    userTouchedModelRef.current = false;
    setRequestError(null);
    const resetSlug = catalogModels[0]?.slug || 'auto';
    applySlugToBodies(resetSlug);
    setResult(null);
  };

  const [clientOrigin, setClientOrigin] = useState(siteUrl);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.origin) {
      setClientOrigin(window.location.origin);
    }
  }, []);

  const liveCurl = useMemo(() => {
    const trimmedKey = apiKey.trim() || 'aether_live_your_key_here';
    const base = clientOrigin || siteUrl;
    const url = `${base}${activeMeta.path}`;

    if (mode === 'models') {
      return apiKey.trim()
        ? `curl ${url} \\\n  -H "Authorization: Bearer ${trimmedKey}"`
        : `curl ${url}`;
    }

    const compactBody = (() => {
      try {
        return JSON.stringify(JSON.parse(activeBody), null, 2);
      } catch {
        return activeBody;
      }
    })();

    if (mode === 'messages') {
      return `curl ${url} \\\n  -H "x-api-key: ${trimmedKey}" \\\n  -H "anthropic-version: 2023-06-01" \\\n  -H "Content-Type: application/json" \\\n  -d '${compactBody}'`;
    }

    return `curl ${url} \\\n  -H "Authorization: Bearer ${trimmedKey}" \\\n  -H "Content-Type: application/json" \\\n  -d '${compactBody}'`;
  }, [activeBody, activeMeta.path, apiKey, clientOrigin, mode, siteUrl]);

  const copyText = async (text: string, setter: (v: boolean) => void) => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        document.body.removeChild(area);
      }
      setter(true);
      window.setTimeout(() => setter(false), 1800);
    } catch {
      setter(false);
    }
  };

  const runRequest = async () => {
    if (running) return;
    if (jsonValidationError) {
      setRequestError(`Fix JSON syntax before sending: ${jsonValidationError}`);
      return;
    }

    setRunning(true);
    setRequestError(null);
    const started = performance.now();

    try {
      const headers = new Headers();
      const token = apiKey.trim();

      if (mode !== 'models') {
        headers.set('Content-Type', 'application/json');
      }
      if (mode === 'messages') {
        if (token) headers.set('x-api-key', token);
        headers.set('anthropic-version', '2023-06-01');
      } else if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }

      const response = await fetch(activeMeta.path, {
        method: activeMeta.method,
        headers,
        body: activeMeta.method === 'POST' ? activeBody : undefined,
        cache: 'no-store',
      });

      const latencyMs = Math.round(performance.now() - started);
      const rawText = await response.text();
      let formattedBody = rawText;
      let firstModelId: string | null = null;

      try {
        const parsed = JSON.parse(rawText) as unknown;
        if (mode === 'models') {
          const liveParsed = parseLiveModelsPayload(parsed);
          if (liveParsed.length > 0) {
            firstModelId = liveParsed[0].slug;
            setCatalogModels(liveParsed);
            if (!userTouchedModelRef.current) {
              applySlugToBodies(liveParsed[0].slug);
            }
          }
        }
        formattedBody = JSON.stringify(parsed, null, 2);
      } catch {
        // Keep raw body text if non-JSON
      }

      const interestingHeaders = [
        'content-type',
        'x-aether-model',
        'x-aether-substitute',
        'x-aether-cache',
        'retry-after',
        'cache-control',
      ];
      const capturedHeaders: Array<{ key: string; value: string }> = [];
      for (const key of interestingHeaders) {
        const val = response.headers.get(key);
        if (val) capturedHeaders.push({ key, value: val });
      }

      setResult({
        status: response.status,
        statusText: response.statusText || (response.ok ? 'OK' : 'Error'),
        ok: response.ok,
        latencyMs,
        headers: capturedHeaders,
        bodyText: formattedBody,
        firstModelId,
      });
    } catch (err: unknown) {
      setRequestError(
        err instanceof Error ? err.message : 'The gateway request failed due to a network error.'
      );
    } finally {
      setRunning(false);
    }
  };

  return (
    <section
      id="try-it"
      className="scroll-mt-24 aether-card p-6 sm:p-8"
      aria-labelledby="try-it-heading"
    >
      <div
        className="flex flex-wrap items-center justify-between gap-3 mb-5 pb-4"
        style={{ borderBottom: '1px solid var(--border-subtle)' }}
      >
        <div>
          <p className="text-xs font-mono mb-1" style={{ color: 'var(--accent)' }}>
            Live API explorer
          </p>
          <div className="flex items-center gap-2.5">
            <Terminal className="w-4 h-4 shrink-0" strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
            <h2 id="try-it-heading" className="font-display text-xl sm:text-2xl font-medium tracking-[-0.015em]">
              Try an endpoint live
            </h2>
          </div>
        </div>

        <div
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border font-mono text-xs"
          style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}
        >
          <span
            className="font-medium"
            style={{ color: activeMeta.method === 'POST' ? 'var(--accent)' : 'var(--success)' }}
          >
            {activeMeta.method}
          </span>
          <span style={{ color: 'var(--text-primary)' }}>{activeMeta.path}</span>
        </div>
      </div>

      <p className="text-sm leading-relaxed mb-5" style={{ color: 'var(--text-secondary)' }}>
        {activeMeta.note}
      </p>

      {/* Endpoint tabs */}
      <div className="flex flex-wrap items-center gap-2 mb-5" role="tablist" aria-label="Gateway endpoint">
        {(Object.keys(ENDPOINT_META) as RunnerMode[]).map((key) => {
          const item = ENDPOINT_META[key];
          const active = mode === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setMode(key);
                setRequestError(null);
              }}
              className="h-9 inline-flex items-center gap-2 px-3 rounded-lg border text-xs font-medium transition-colors"
              style={{
                borderColor: active ? 'var(--accent)' : 'var(--border-color)',
                background: active ? 'var(--accent-subtle)' : 'var(--bg-main)',
                color: active ? 'var(--accent)' : 'var(--text-secondary)',
              }}
            >
              <span
                className="font-mono text-[11px]"
                style={{ color: item.method === 'POST' ? 'var(--accent)' : 'var(--success)' }}
              >
                {item.method}
              </span>
              {item.label}
            </button>
          );
        })}
      </div>

      {/* API key & model strip */}
      <div
        className="rounded-xl border p-4 mb-5 space-y-3"
        style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex-1">
            <label
              htmlFor="docs-runner-key"
              className="block text-xs font-medium mb-1.5"
              style={{ color: 'var(--text-primary)' }}
            >
              Gateway API key{' '}
              <span className="font-normal" style={{ color: 'var(--text-muted)' }}>
                {mode === 'models' ? '(optional for GET /models)' : '(required for completion endpoints)'}
              </span>
            </label>
            <div className="relative flex items-center">
              <input
                id="docs-runner-key"
                type={showKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                placeholder="aether_live_your_key_here"
                className="w-full h-9 rounded-lg border pl-3 pr-9 text-xs font-mono outline-none transition-colors focus:border-[var(--accent)]"
                style={{
                  borderColor: 'var(--border-color)',
                  background: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                }}
              />
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                className="absolute right-2 p-1 rounded"
                style={{ color: 'var(--text-muted)' }}
                aria-label={showKey ? 'Hide API key' : 'Show API key'}
              >
                {showKey ? (
                  <EyeOff className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                ) : (
                  <Eye className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <div className="flex items-end gap-2 pt-1 sm:pt-5">
            <button
              type="button"
              onClick={handleReset}
              className="btn btn-sm"
              title="Reset sample request"
            >
              <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
              Reset
            </button>
            <button
              type="button"
              onClick={() => void runRequest()}
              disabled={running}
              className="btn btn-primary btn-sm whitespace-nowrap"
            >
              {running ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.5} aria-hidden="true" />
              ) : (
                <Play className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
              )}
              {running ? 'Sending' : 'Send request'}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
          <span>Kept strictly in page memory; never written to browser storage or URLs.</span>
          <Link
            href="/dashboard/api-keys"
            className="font-medium hover:underline"
            style={{ color: 'var(--accent)' }}
          >
            Create or view key prefix
          </Link>
        </div>

        {mode !== 'models' && (
          <div className="pt-3 border-t space-y-2.5" style={{ borderColor: 'var(--border-subtle)' }}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <label
                  htmlFor="docs-live-model-select"
                  className="text-xs font-medium"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Live model slug
                </label>
                <span className="text-[11px] font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                  {catalogModels.length > 0
                    ? `${catalogModels.length} live in catalogue`
                    : 'Gateway auto-routing'}
                </span>
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto min-w-0">
                <select
                  id="docs-live-model-select"
                  value={activeModelSlug}
                  onChange={(e) => applyModelToPayload(e.target.value)}
                  aria-label="Live catalog model slug"
                  className="h-8 flex-1 min-w-0 sm:w-64 rounded-lg border px-2.5 text-xs font-mono outline-none transition-colors focus:border-[var(--accent)] truncate"
                  style={{
                    borderColor: 'var(--border-color)',
                    background: 'var(--bg-surface)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {catalogModels.length > 0 && (
                    <optgroup label="Live gateway catalogue">
                      {catalogModels.map((m) => (
                        <option key={m.slug} value={m.slug}>
                          {m.slug}{m.isFree ? ' (free)' : ''}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  <option value="auto">auto · Gateway smart routing</option>
                  {activeModelSlug &&
                    activeModelSlug !== 'auto' &&
                    !catalogModels.some((m) => m.slug === activeModelSlug) && (
                      <option value={activeModelSlug}>{activeModelSlug}</option>
                    )}
                </select>

                <button
                  type="button"
                  onClick={() => void syncLiveCatalog({ reportErrors: true })}
                  disabled={syncingCatalog}
                  className="h-8 px-2.5 rounded-lg border inline-flex items-center gap-1.5 text-xs font-medium transition-colors hover:bg-[var(--surface-raised)] shrink-0"
                  style={{
                    borderColor: 'var(--border-color)',
                    background: 'var(--bg-surface)',
                    color: 'var(--text-secondary)',
                  }}
                  title="Refresh model slugs from GET /api/v1/models"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${syncingCatalog ? 'animate-spin' : ''}`}
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <span>{syncingCatalog ? 'Syncing' : 'Sync live'}</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {modelChoices.map((slug) => {
                const isSelected = activeModelSlug === slug;
                return (
                  <button
                    key={slug}
                    type="button"
                    onClick={() => applyModelToPayload(slug)}
                    className="h-7 px-2.5 rounded-md border font-mono text-[11px] transition-colors"
                    style={{
                      borderColor: isSelected ? 'var(--accent)' : 'var(--border-color)',
                      background: isSelected ? 'var(--accent-subtle)' : 'var(--bg-surface)',
                      color: isSelected ? 'var(--accent)' : 'var(--text-secondary)',
                    }}
                  >
                    {slug}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {requestError && (
        <div
          className="mb-4 flex items-start gap-2 rounded-lg border px-3 py-2.5 text-xs"
          style={{
            borderColor: 'color-mix(in srgb, var(--danger) 35%, transparent)',
            background: 'var(--danger-subtle)',
            color: 'var(--text-primary)',
          }}
          role="alert"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.5} style={{ color: 'var(--danger)' }} aria-hidden="true" />
          <span>{requestError}</span>
        </div>
      )}

      {/* Split request / response grid */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* Left: Request Editor / Live cURL */}
        <div
          className="rounded-xl border overflow-hidden flex flex-col"
          style={{ borderColor: 'var(--border-color)', background: 'var(--bg-code)' }}
        >
          <div
            className="flex items-center justify-between gap-2 px-3.5 h-10 border-b"
            style={{ borderColor: 'var(--border-color)', background: 'var(--bg-code-header)' }}
          >
            <div className="flex items-center gap-1" role="tablist" aria-label="Request view">
              <button
                type="button"
                role="tab"
                aria-selected={leftTab === 'body'}
                onClick={() => setLeftTab('body')}
                className="h-7 px-2.5 rounded-md text-xs font-medium transition-colors"
                style={{
                  background: leftTab === 'body' ? 'var(--bg-surface)' : 'transparent',
                  color: leftTab === 'body' ? 'var(--accent)' : 'var(--text-muted)',
                }}
              >
                {mode === 'models' ? 'Request details' : 'JSON payload'}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={leftTab === 'curl'}
                onClick={() => setLeftTab('curl')}
                className="h-7 px-2.5 rounded-md text-xs font-medium transition-colors"
                style={{
                  background: leftTab === 'curl' ? 'var(--bg-surface)' : 'transparent',
                  color: leftTab === 'curl' ? 'var(--accent)' : 'var(--text-muted)',
                }}
              >
                cURL
              </button>
            </div>

            <button
              type="button"
              onClick={() => void copyText(liveCurl, setCopiedCurl)}
              className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-medium transition-colors"
              style={{ color: copiedCurl ? 'var(--accent)' : 'var(--text-muted)' }}
            >
              {copiedCurl ? (
                <Check className="w-3 h-3" strokeWidth={1.5} aria-hidden="true" />
              ) : (
                <Copy className="w-3 h-3" strokeWidth={1.5} aria-hidden="true" />
              )}
              {copiedCurl ? 'Copied' : 'Copy cURL'}
            </button>
          </div>

          {leftTab === 'body' ? (
            mode === 'models' ? (
              <div className="p-4 font-mono text-xs space-y-2 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                <div>
                  <span style={{ color: 'var(--text-muted)' }}>Method:</span>{' '}
                  <span style={{ color: 'var(--success)' }}>GET</span>
                </div>
                <div>
                  <span style={{ color: 'var(--text-muted)' }}>Endpoint:</span>{' '}
                  <span style={{ color: 'var(--text-primary)' }}>/api/v1/models</span>
                </div>
                <div>
                  <span style={{ color: 'var(--text-muted)' }}>Auth:</span>{' '}
                  <span>Public catalogue read</span>
                </div>
                <p className="pt-2 font-sans text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  Click Send request to fetch live deduplicated models from this deployment and populate the model selector for POST requests.
                </p>
              </div>
            ) : (
              <div className="flex-1 flex flex-col">
                <label htmlFor="docs-runner-json" className="sr-only">
                  Request JSON body
                </label>
                <textarea
                  id="docs-runner-json"
                  value={activeBody}
                  onChange={(e) => setActiveBody(e.target.value)}
                  rows={12}
                  spellCheck={false}
                  className="w-full flex-1 p-4 font-mono text-xs leading-relaxed bg-transparent outline-none resize-y"
                  style={{ color: 'var(--text-primary)' }}
                />
                {jsonValidationError && (
                  <div
                    className="px-3.5 py-2 border-t text-[11px] font-mono"
                    style={{
                      borderColor: 'var(--border-color)',
                      color: 'var(--danger)',
                      background: 'var(--danger-subtle)',
                    }}
                  >
                    JSON syntax: {jsonValidationError}
                  </div>
                )}
              </div>
            )
          ) : (
            <pre
              className="p-4 text-xs leading-relaxed font-mono overflow-x-auto max-h-80"
              style={{ color: 'var(--text-primary)' }}
            >
              <code>{liveCurl}</code>
            </pre>
          )}
        </div>

        {/* Right: Response Output */}
        <div
          className="rounded-xl border overflow-hidden flex flex-col"
          style={{ borderColor: 'var(--border-color)', background: 'var(--bg-code)' }}
        >
          <div
            className="flex flex-wrap items-center justify-between gap-2 px-3.5 min-h-10 py-1.5 border-b"
            style={{ borderColor: 'var(--border-color)', background: 'var(--bg-code-header)' }}
          >
            <div className="flex items-center gap-2 text-xs font-mono tabular-nums">
              <span style={{ color: 'var(--text-muted)' }}>Response</span>
              {result && (
                <>
                  <span
                    className="px-1.5 py-0.5 rounded text-[11px]"
                    style={{
                      background: result.ok ? 'var(--success-subtle)' : 'var(--danger-subtle)',
                      color: result.ok ? 'var(--success)' : 'var(--danger)',
                    }}
                  >
                    {result.status} {result.statusText}
                  </span>
                  <span style={{ color: 'var(--text-muted)' }}>{result.latencyMs} ms</span>
                </>
              )}
            </div>

            {result && (
              <div className="flex items-center gap-2">
                {result.firstModelId && (
                  <button
                    type="button"
                    onClick={() => applyModelToPayload(result.firstModelId!)}
                    className="px-2 py-1 rounded text-[11px] font-medium transition-colors"
                    style={{ background: 'var(--accent-subtle)', color: 'var(--accent)' }}
                  >
                    Test first model
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void copyText(result.bodyText, setCopiedResponse)}
                  className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-medium transition-colors"
                  style={{ color: copiedResponse ? 'var(--accent)' : 'var(--text-muted)' }}
                >
                  {copiedResponse ? (
                    <Check className="w-3 h-3" strokeWidth={1.5} aria-hidden="true" />
                  ) : (
                    <Copy className="w-3 h-3" strokeWidth={1.5} aria-hidden="true" />
                  )}
                  {copiedResponse ? 'Copied' : 'Copy JSON'}
                </button>
              </div>
            )}
          </div>

          {result ? (
            <div className="flex-1 flex flex-col min-h-[240px]">
              {result.headers.length > 0 && (
                <div
                  className="px-4 py-2 border-b flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-mono"
                  style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
                >
                  {result.headers.map((h) => (
                    <span key={h.key}>
                      <span style={{ color: 'var(--text-secondary)' }}>{h.key}:</span>{' '}
                      <span style={{ color: 'var(--text-primary)' }}>{h.value}</span>
                    </span>
                  ))}
                </div>
              )}
              <pre
                className="p-4 text-xs leading-relaxed font-mono overflow-auto max-h-80 flex-1"
                style={{ color: 'var(--text-primary)' }}
              >
                <code>{result.bodyText}</code>
              </pre>
            </div>
          ) : (
            <div
              className="flex-1 min-h-[240px] flex flex-col items-center justify-center text-center p-6 text-xs"
              style={{ color: 'var(--text-muted)' }}
            >
              <p className="mb-1 font-medium" style={{ color: 'var(--text-secondary)' }}>
                No response captured yet
              </p>
              <p className="max-w-xs leading-relaxed">
                Send a request to inspect status headers, failover metadata, and live JSON payloads.
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
