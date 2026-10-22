'use client';

import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Send, Square, Sparkles, RotateCcw } from 'lucide-react';
import { getSession } from '@/lib/supabase/client';
import { planCanUsePaidModels as planReachesPaidModels } from '@/lib/gateway/usage';

/**
 * The playground.
 *
 * It talks to `/api/playground`, which runs the same routing and failover as
 * the public gateway, so what the user sees here is what their own code will
 * get.
 */

export interface PlaygroundModel {
  slug: string;
  displayName: string;
  tier: string;
  isFree: boolean;
}

export function PlaygroundClient({ models: initialModels }: { models: PlaygroundModel[] }) {
  const searchParams = useSearchParams();
  const [models, setModels] = useState<PlaygroundModel[]>(initialModels);
  const [model, setModel] = useState(searchParams.get('model') || 'auto');
  const [prompt, setPrompt] = useState('');
  const [response, setResponse] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [meta, setMeta] = useState<{ provider?: string; model?: string }>({});
  const [signedIn, setSignedIn] = useState<boolean | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const outputRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    getSession().then((session) => {
      setSignedIn(Boolean(session));
      if (!session?.access_token) return;

      // The plan decides which models the account may call. A free account
      // only reaches the free models, so the list is narrowed to match
      // instead of offering something the gateway will refuse.
      fetch('/api/usage?days=1&limit=1', {
        headers: { Authorization: `Bearer ${session.access_token}` },
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((body: { data?: { quota?: { planSlug?: string } } } | null) => {
          const plan = body?.data?.quota?.planSlug;
          if (plan && !planReachesPaidModels(plan)) {
            setModels((current) => current.filter((m) => m.isFree));
            setModel((current) => (current === 'auto' ? 'auto' : current));
          }
        })
        .catch(() => {
          // The plan lookup is a nicety. If it fails the server enforces the
          // rule anyway.
        });
    });
  }, []);

  useEffect(() => {
    outputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [response]);

  const run = async () => {
    const text = prompt.trim();
    if (!text || streaming) return;

    setResponse('');
    setError(null);
    setStreaming(true);

    const session = await getSession();
    if (!session?.access_token) {
      setError('Sign in to use the playground.');
      setStreaming(false);
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await fetch('/api/playground', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: text }],
        }),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        const body = await res.json().catch(() => ({}));
        setError(body?.error || `The request failed with status ${res.status}.`);
        setStreaming(false);
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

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
            const event = JSON.parse(payload);
            if (event.type === 'text') {
              setResponse((prev) => prev + (event.content || ''));
            } else if (event.type === 'meta') {
              setMeta({ provider: event.provider, model: event.model });
            } else if (event.type === 'done') {
              setMeta({ provider: event.provider, model: event.model });
            } else if (event.type === 'error') {
              setError(event.error);
            }
          } catch {
            // A partial line. It is handled on the next chunk.
          }
        }
      }
    } catch (err: unknown) {
      if ((err as Error).name !== 'AbortError') {
        setError((err as Error).message || 'The request failed.');
      }
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  };

  const stop = () => {
    abortRef.current?.abort();
    setStreaming(false);
  };

  const reset = () => {
    setPrompt('');
    setResponse('');
    setError(null);
    setMeta({});
  };

  return (
    <div className="grid lg:grid-cols-[280px_1fr] gap-6">
      {/* ------------------------------------------------------- controls */}
      <aside className="space-y-4">
        <div
          className="rounded-2xl border p-4"
          style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
        >
          <label
            className="block text-[10px] font-mono uppercase tracking-wider mb-2"
            style={{ color: 'var(--text-muted)' }}
          >
            Model
          </label>
          <select
            value={model}
            onChange={(e) => setModel(e.target.value)}
            className="w-full bg-transparent border rounded-lg px-2.5 py-2 text-sm focus:outline-none"
            style={{
              borderColor: 'var(--border-color)',
              color: 'var(--text-primary)',
              background: 'var(--bg-main)',
            }}
          >
            <option value="auto">Auto (gateway picks)</option>
            {models.map((m) => (
              <option key={m.slug} value={m.slug}>
                {m.displayName}
              </option>
            ))}
          </select>
          <p className="text-[11px] mt-2.5 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            Auto lets the gateway choose a model based on the request.
          </p>
        </div>

        {signedIn === false && (
          <div
            className="rounded-2xl border p-4"
            style={{
              borderColor: 'color-mix(in srgb, var(--accent) 25%, var(--border-color))',
              background: 'var(--accent-subtle)',
            }}
          >
            <p className="text-[13px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              Sign in to use the playground. A free account comes with a million tokens a
              month.
            </p>
            <a
              href="/login?mode=signup"
              className="inline-block mt-3 text-sm font-medium"
              style={{ color: 'var(--accent)' }}
            >
              Create an account
            </a>
          </div>
        )}
      </aside>

      {/* ---------------------------------------------------------- stage */}
      <div className="min-w-0">
        <div
          className="rounded-2xl border overflow-hidden"
          style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
        >
          {/* output */}
          <div className="min-h-[320px] max-h-[54vh] overflow-y-auto p-5 sm:p-6">
            {response === '' && !streaming && !error ? (
              <div className="h-full min-h-[280px] flex flex-col items-center justify-center text-center">
                <Sparkles
                  className="w-7 h-7 mb-3"
                  style={{ color: 'var(--text-muted)' }}
                  aria-hidden="true"
                />
                <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                  Send a prompt to see the response.
                </p>
              </div>
            ) : (
              <div className="text-sm leading-relaxed whitespace-pre-wrap" ref={outputRef}>
                {response}
                {streaming && (
                  <span
                    className="inline-block w-2 h-4 ml-0.5 align-text-bottom animate-pulse"
                    style={{ background: 'var(--accent)' }}
                  />
                )}
              </div>
            )}

            {error && (
              <p
                className="mt-4 text-sm rounded-lg px-3 py-2"
                style={{ background: 'var(--accent-subtle)', color: 'var(--text-primary)' }}
              >
                {error}
              </p>
            )}
          </div>

          {/* meta bar */}
          {(meta.provider || meta.model) && (
            <div
              className="flex items-center gap-3 px-5 h-9 border-t text-[11px] font-mono"
              style={{ borderColor: 'var(--border-color)', background: 'var(--bg-sidebar)', color: 'var(--text-muted)' }}
            >
              {meta.provider && <span>via {meta.provider}</span>}
              {meta.model && <span className="truncate">{meta.model}</span>}
            </div>
          )}

          {/* composer */}
          <div
            className="border-t p-4"
            style={{ borderColor: 'var(--border-color)', background: 'var(--bg-sidebar)' }}
          >
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  void run();
                }
              }}
              rows={3}
              placeholder="Ask something. Ctrl or Cmd plus Enter sends it."
              className="w-full bg-transparent border rounded-lg px-3 py-2.5 text-sm resize-none focus:outline-none"
              style={{ borderColor: 'var(--composer-border)', color: 'var(--text-primary)' }}
            />
            <div className="flex items-center gap-2 mt-3">
              {streaming ? (
                <button
                  type="button"
                  onClick={stop}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium transition-opacity hover:opacity-90"
                  style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                >
                  <Square className="w-3.5 h-3.5" aria-hidden="true" />
                  Stop
                </button>
              ) : (
                <button
                  type="button"
                  onClick={run}
                  disabled={!prompt.trim()}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium transition-all duration-200 hover:brightness-110 disabled:opacity-40 disabled:hover:brightness-100"
                  style={{
                    background: 'var(--accent)',
                    color: 'var(--accent-contrast)',
                    boxShadow: '0 8px 24px -8px rgba(0, 102, 255, 0.7)',
                  }}
                >
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                  Send
                </button>
              )}

              <button
                type="button"
                onClick={reset}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm transition-colors"
                style={{ color: 'var(--text-muted)' }}
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Clear
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
