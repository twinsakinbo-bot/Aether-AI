'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { useSearchParams } from 'next/navigation';
import { Send, Square, Sparkles, RotateCcw } from 'lucide-react';
import { getSession } from '@/lib/supabase/client';
import { planCanUsePaidModels as planReachesPaidModels } from '@/lib/gateway/usage';
import { PlaygroundSidebar, type ConversationSummary, type PresetSummary } from './PlaygroundSidebar';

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
  /** chat, image, speech, transcription, video. */
  kind?: string;
  vendor?: string | null;
}

/**
 * The playground's sections.
 *
 * A gateway serves four kinds of work, and a tab that mixes them offers
 * requests the chosen model will refuse. Each tab lists only the models that
 * can answer it. Audio covers both directions, because a person looking for
 * speech does not think of speaking and transcribing as different sections.
 */
type Modality = 'chat' | 'image' | 'audio' | 'video';

const TABS: { id: Modality; label: string }[] = [
  { id: 'chat', label: 'Chat' },
  { id: 'image', label: 'Image' },
  { id: 'audio', label: 'Audio' },
  { id: 'video', label: 'Video' },
];

/** Whether a model belongs in a tab. */
function belongsTo(model: PlaygroundModel, tab: Modality): boolean {
  const kind = (model.kind || 'chat').toLowerCase();
  if (tab === 'chat') return kind === 'chat' || kind === 'other';
  if (tab === 'audio') return kind === 'speech' || kind === 'transcription';
  return kind === tab;
}

interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

function formatThread(turns: ChatTurn[]): string {
  return turns
    .map((m) => (m.role === 'assistant' ? m.content : `> ${m.content}`))
    .join('\n\n');
}

export function PlaygroundClient({ models: initialModels }: { models: PlaygroundModel[] }) {
  const searchParams = useSearchParams();
  const [models, setModels] = useState<PlaygroundModel[]>(initialModels);
  const [model, setModel] = useState(searchParams.get('model') || 'auto');
  const [prompt, setPrompt] = useState('');
  const [systemPrompt, setSystemPrompt] = useState('');
  const [thread, setThread] = useState<ChatTurn[]>([]);
  const [response, setResponse] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [meta, setMeta] = useState<{ model?: string }>({});
  const [signedIn, setSignedIn] = useState<boolean | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const outputRef = useRef<HTMLDivElement | null>(null);

  // Conversation management
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [presets, setPresets] = useState<PresetSummary[]>([]);
  const [totalTokens, setTotalTokens] = useState(0);
  const [sidebarOpen, setSidebarOpen] = useState(true);

  // Modality and the media result the non-chat tabs show.
  const [modality, setModality] = useState<Modality>('chat');
  const [mediaBusy, setMediaBusy] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [images, setImages] = useState<string[]>([]);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [transcript, setTranscript] = useState<string | null>(null);
  const [videoJob, setVideoJob] = useState<{ id: string; status: string } | null>(null);
  const [audioFile, setAudioFile] = useState<File | null>(null);

  const modelsForTab = models.filter((m) => belongsTo(m, modality));
  const selectedMediaModel = modelsForTab.find((m) => m.slug === model) ?? modelsForTab[0];

  const fetchConversations = useCallback(async () => {
    const session = await getSession();
    if (!session?.access_token) return;
    try {
      const res = await fetch('/api/playground/conversations', {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (res.ok) {
        const body = await res.json();
        setConversations(body.data?.conversations ?? []);
      }
    } catch { /* The list is a nicety. */ }
  }, []);

  const fetchPresets = useCallback(async () => {
    const session = await getSession();
    if (!session?.access_token) return;
    try {
      const res = await fetch('/api/playground/presets', {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (res.ok) {
        const body = await res.json();
        setPresets(body.data?.presets ?? []);
      }
    } catch { /* The list is a nicety. */ }
  }, []);

  const openConversation = useCallback(async (id: string) => {
    const session = await getSession();
    if (!session?.access_token) return;
    try {
      const res = await fetch(`/api/playground/conversations/${id}`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (res.ok) {
        const body = await res.json();
        const found = body.data;
        setModality('chat');
        setActiveConversationId(id);
        setError(null);
        const messages: Array<{ role: string; content: string; totalTokens?: number }> =
          found?.messages ?? [];
        const loadedTurns: ChatTurn[] = messages
          .filter((m) => m.role === 'user' || m.role === 'assistant')
          .map((m) => ({
            role: m.role === 'assistant' ? 'assistant' : 'user',
            content: m.content,
          }));
        setThread(loadedTurns);
        // The thread reads back as it was had, so a conversation can be
        // continued rather than started again.
        setResponse(formatThread(loadedTurns));
        setTotalTokens(
          messages.reduce((sum, m) => sum + (typeof m.totalTokens === 'number' ? m.totalTokens : 0), 0)
        );
        if (found?.conversation?.model) setModel(found.conversation.model);
        if (typeof found?.conversation?.systemPrompt === 'string') {
          setSystemPrompt(found.conversation.systemPrompt);
        }
      }
    } catch { /* Will retry on next open. */ }
  }, []);

  useEffect(() => {
    getSession().then((session) => {
      setSignedIn(Boolean(session));
      if (!session?.access_token) return;

      // Load conversations and presets
      fetchConversations();
      fetchPresets();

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
            setModels((current) => {
              const freeList = current.filter((m) => m.isFree);
              setModel((selected) => {
                if (selected === 'auto') return 'auto';
                return freeList.some((m) => m.slug === selected) ? selected : 'auto';
              });
              return freeList;
            });
          }
        })
        .catch(() => {
          // The plan lookup is a nicety. If it fails the server enforces the
          // rule anyway.
        });
    });
  }, [fetchConversations, fetchPresets]);

  useEffect(() => {
    outputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [response]);

  const run = async () => {
    const text = prompt.trim();
    if (!text || streaming) return;

    setError(null);
    setStreaming(true);

    const session = await getSession();
    if (!session?.access_token) {
      setError('Sign in to use the playground.');
      setStreaming(false);
      return;
    }

    const previousThread = thread;
    const nextMessages: ChatTurn[] = [...previousThread, { role: 'user', content: text }];
    setPrompt('');
    setThread([...nextMessages, { role: 'assistant', content: '' }]);
    setResponse(formatThread(nextMessages));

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
          messages: nextMessages,
          systemPrompt: systemPrompt.trim() || undefined,
          conversationId: activeConversationId || undefined,
        }),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        const body = await res.json().catch(() => ({}));
        setError(body?.error || `The request failed with status ${res.status}.`);
        setThread(previousThread);
        setResponse(formatThread(previousThread));
        setPrompt(text);
        setStreaming(false);
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let assistantReply = '';
      let reasoningReply = '';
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
            const event = JSON.parse(payload);
            if (event.type === 'text') {
              assistantReply += event.content || '';
              const liveTurns: ChatTurn[] = [
                ...nextMessages,
                { role: 'assistant', content: assistantReply },
              ];
              setThread(liveTurns);
              setResponse(formatThread(liveTurns));
            } else if (event.type === 'reasoning' && !assistantReply) {
              reasoningReply += event.content || '';
              const liveTurns: ChatTurn[] = [
                ...nextMessages,
                { role: 'assistant', content: reasoningReply },
              ];
              setThread(liveTurns);
              setResponse(formatThread(liveTurns));
            } else if (event.type === 'usage') {
              if (typeof event.totalTokens === 'number' && event.totalTokens > 0) {
                turnTokens = event.totalTokens;
              }
            } else if (event.type === 'meta') {
              setMeta({ model: event.model });
              if (event.conversationId) setActiveConversationId(event.conversationId);
            } else if (event.type === 'done') {
              setMeta({ model: event.model });
              const reportedTokens =
                typeof event.totalTokens === 'number' && event.totalTokens > 0
                  ? event.totalTokens
                  : turnTokens;
              if (reportedTokens > 0) {
                setTotalTokens((prev) => prev + reportedTokens);
              }
              fetchConversations();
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
    setThread([]);
    setResponse('');
    setTotalTokens(0);
    setError(null);
    setMeta({});
  };

  /** Switches tab and points the model picker at something that tab serves. */
  const switchModality = (next: Modality) => {
    setModality(next);
    setMediaError(null);
    setError(null);
    if (next === 'chat') {
      setModel('auto');
      return;
    }
    const first = models.find((m) => belongsTo(m, next));
    setModel(first?.slug ?? 'auto');
  };

  const runMedia = async () => {
    if (mediaBusy || !selectedMediaModel) return;

    const kindOfModel = (selectedMediaModel.kind || '').toLowerCase();
    if (modality === 'audio' && kindOfModel === 'transcription') {
      if (!audioFile) {
        setMediaError('Choose an audio file to transcribe.');
        return;
      }
    } else if (!prompt.trim()) {
      return;
    }

    setMediaBusy(true);
    setMediaError(null);
    setImages([]);
    setAudioUrl(null);
    setTranscript(null);
    setVideoJob(null);

    const session = await getSession();
    if (!session?.access_token) {
      setMediaError('Sign in to use the playground.');
      setMediaBusy(false);
      return;
    }

    try {
      let audio: { data: string; mediaType: string } | undefined;
      if (modality === 'audio' && kindOfModel === 'transcription' && audioFile) {
        const buffer = await audioFile.arrayBuffer();
        let binary = '';
        const bytes = new Uint8Array(buffer);
        for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
        audio = { data: btoa(binary), mediaType: audioFile.type || 'audio/wav' };
      }

      const res = await fetch('/api/playground/media', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          kind: kindOfModel === 'transcription' ? 'transcription' : kindOfModel || modality,
          model: selectedMediaModel.slug,
          prompt: prompt.trim(),
          audio,
        }),
      });

      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMediaError(payload?.error || `The request failed with status ${res.status}.`);
        return;
      }

      const data = payload.data ?? {};
      if (data.images?.length) setImages(data.images);
      if (data.audio) setAudioUrl(`data:audio/${data.format || 'mp3'};base64,${data.audio}`);
      if (typeof data.text === 'string') setTranscript(data.text);
      if (data.id) setVideoJob({ id: data.id, status: data.status || 'queued' });
    } catch {
      setMediaError('The request could not be completed.');
    } finally {
      setMediaBusy(false);
    }
  };

  return (
    <div className="flex flex-1 min-h-0">
      {/* Conversation sidebar */}
      {sidebarOpen && signedIn && (
        <PlaygroundSidebar
          conversations={conversations}
          activeId={activeConversationId}
          presets={presets}
          onOpen={openConversation}
          onNew={() => {
            setActiveConversationId(null);
            reset();
          }}
          onDelete={async (id) => {
            const session = await getSession();
            if (!session?.access_token) return;
            await fetch(`/api/playground/conversations/${id}`, {
              method: 'DELETE',
              headers: { Authorization: `Bearer ${session.access_token}` },
            });
            if (activeConversationId === id) {
              setActiveConversationId(null);
              reset();
            }
            fetchConversations();
          }}
          onUsePreset={(preset) => {
            setModality('chat');
            setSystemPrompt(preset.systemPrompt);
          }}
          onSavePreset={async () => {
            const textToSave = systemPrompt.trim() || prompt.trim();
            if (!textToSave) {
              setError('Write a system prompt (or a message in the prompt box) before saving a preset.');
              return;
            }
            const session = await getSession();
            if (!session?.access_token) return;
            const label = textToSave.replace(/\s+/g, ' ').slice(0, 32);
            await fetch('/api/playground/presets', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${session.access_token}`,
              },
              body: JSON.stringify({ name: label || 'My preset', systemPrompt: textToSave }),
            });
            fetchPresets();
          }}
          onDeletePreset={async (id) => {
            const session = await getSession();
            if (!session?.access_token) return;
            await fetch(`/api/playground/presets?id=${encodeURIComponent(id)}`, {
              method: 'DELETE',
              headers: { Authorization: `Bearer ${session.access_token}` },
            });
            fetchPresets();
          }}
          onClose={() => setSidebarOpen(false)}
        />
      )}

    <div className="flex-1 flex flex-col min-w-0 min-h-0">
      {/* ------------------------------------------------------- tabs */}
      <div
        role="tablist"
        aria-label="What to make"
        className="flex items-center gap-1 px-4 sm:px-6 pt-4 border-b shrink-0"
        style={{ borderColor: 'var(--border-color)' }}
      >
        {TABS.map((tab) => {
          const active = modality === tab.id;
          const count = models.filter((m) => belongsTo(m, tab.id)).length;
          return (
            <button
              key={tab.id}
              role="tab"
              type="button"
              aria-selected={active}
              onClick={() => switchModality(tab.id)}
              className="relative px-3 py-2 text-[13px] font-medium transition-colors rounded-t-lg"
              style={{ color: active ? 'var(--text-primary)' : 'var(--text-muted)' }}
            >
              {tab.label}
              <span className="ml-1.5 text-[10px] font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                {count}
              </span>
              {active && (
                <span
                  className="absolute left-0 right-0 -bottom-px h-0.5 rounded-full"
                  style={{ background: 'var(--accent)' }}
                />
              )}
            </button>
          );
        })}

        {signedIn && (
          <button
            type="button"
            onClick={() => setSidebarOpen((open) => !open)}
            className="ml-auto mr-1 px-2.5 py-1.5 rounded-lg text-[12px] transition-colors"
            style={{ color: 'var(--text-muted)' }}
          >
            {sidebarOpen ? 'Hide chats' : 'Show chats'}
          </button>
        )}
      </div>

      <div className="flex-1 min-h-0 grid lg:grid-cols-[280px_1fr] gap-6 p-4 sm:p-6 overflow-y-auto">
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
            {modality === 'chat' && <option value="auto">Auto (gateway picks)</option>}
            {modelsForTab.map((m) => (
              <option key={m.slug} value={m.slug}>
                {m.displayName}
              </option>
            ))}
          </select>
          <p className="text-[11px] mt-2.5 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            {modelsForTab.length === 0
              ? `No ${modality} model is published yet.`
              : modality === 'chat'
                ? 'Auto lets the gateway choose a model based on the request.'
                : `Only ${modality} models are listed here.`}
          </p>
        </div>

        {modality === 'chat' && (
          <div
            className="rounded-2xl border p-4"
            style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
          >
            <label
              className="block text-[10px] font-mono uppercase tracking-wider mb-2"
              style={{ color: 'var(--text-muted)' }}
            >
              System prompt
            </label>
            <textarea
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              rows={3}
              placeholder="Optional instructions for the assistant..."
              className="w-full bg-transparent border rounded-lg px-2.5 py-2 text-xs resize-none focus:outline-none"
              style={{
                borderColor: 'var(--border-color)',
                color: 'var(--text-primary)',
                background: 'var(--bg-main)',
              }}
            />
          </div>
        )}

        {signedIn === false && (
          <div
            className="rounded-2xl border p-4"
            style={{
              borderColor: 'color-mix(in srgb, var(--accent) 25%, var(--border-color))',
              background: 'var(--accent-subtle)',
            }}
          >
            <p className="text-[13px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              Sign in to use the playground. A free account comes with ten million tokens at
              sign-up and a million tokens a day.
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
        {modality !== 'chat' ? (
          <MediaStage
            modality={modality}
            model={selectedMediaModel}
            prompt={prompt}
            onPrompt={setPrompt}
            busy={mediaBusy}
            error={mediaError}
            images={images}
            audioUrl={audioUrl}
            transcript={transcript}
            videoJob={videoJob}
            audioFile={audioFile}
            onAudioFile={setAudioFile}
            onRun={runMedia}
            signedIn={signedIn}
          />
        ) : (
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
          <div
            className="flex items-center gap-3 px-5 h-9 border-t text-[11px] font-mono"
            style={{ borderColor: 'var(--border-color)', background: 'var(--bg-sidebar)', color: 'var(--text-muted)' }}
          >
            {meta.model && <span className="truncate">{meta.model}</span>}
            <span className="ml-auto shrink-0 tabular-nums">
              {totalTokens.toLocaleString('en-US')} tokens in this chat
            </span>
          </div>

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
        )}
      </div>
      </div>
    </div>
    </div>
  );
}

/**
 * The stage for the image, audio, and video tabs.
 *
 * These tabs do not stream and they do not keep a conversation, because a
 * picture is not a reply. What they show is the thing that was made, plus the
 * one control that made it.
 */
function MediaStage({
  modality,
  model,
  prompt,
  onPrompt,
  busy,
  error,
  images,
  audioUrl,
  transcript,
  videoJob,
  audioFile,
  onAudioFile,
  onRun,
  signedIn,
}: {
  modality: Modality;
  model: PlaygroundModel | undefined;
  prompt: string;
  onPrompt: (value: string) => void;
  busy: boolean;
  error: string | null;
  images: string[];
  audioUrl: string | null;
  transcript: string | null;
  videoJob: { id: string; status: string } | null;
  audioFile: File | null;
  onAudioFile: (file: File | null) => void;
  onRun: () => void;
  signedIn: boolean | null;
}) {
  const kind = (model?.kind || '').toLowerCase();
  const transcribes = modality === 'audio' && kind === 'transcription';
  const canRun = transcribes ? Boolean(audioFile) : prompt.trim().length > 0;

  return (
    <div
      className="rounded-2xl border overflow-hidden"
      style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
    >
      <div className="min-h-[320px] max-h-[54vh] overflow-y-auto p-5 sm:p-6">
        {!model ? (
          <div className="min-h-[280px] flex items-center justify-center text-center text-sm" style={{ color: 'var(--text-secondary)' }}>
            No model of this kind is published yet.
          </div>
        ) : modality === 'image' && images.length > 0 ? (
          <div className="grid grid-cols-2 gap-3">
            {images.map((b64, index) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={index}
                src={b64.startsWith('data:') ? b64 : `data:image/png;base64,${b64}`}
                alt={`Generated image ${index + 1}`}
                className="w-full rounded-xl border"
                style={{ borderColor: 'var(--border-color)' }}
              />
            ))}
          </div>
        ) : modality === 'audio' && audioUrl ? (
          <div className="space-y-3">
            <audio controls src={audioUrl} className="w-full" />
            <a
              href={audioUrl}
              download={`speech.${audioUrl.includes('audio/wav') ? 'wav' : 'mp3'}`}
              className="text-sm font-medium"
              style={{ color: 'var(--accent)' }}
            >
              Download the audio
            </a>
          </div>
        ) : modality === 'audio' && transcript !== null ? (
          <div className="text-sm leading-relaxed whitespace-pre-wrap">{transcript || 'No speech was found in that file.'}</div>
        ) : modality === 'video' && videoJob ? (
          <div className="space-y-2 text-sm">
            <p style={{ color: 'var(--text-secondary)' }}>
              The job was accepted. Video renders on the backend and is collected
              by its id rather than returned in this response.
            </p>
            <p className="font-mono text-[12.5px]" style={{ color: 'var(--text-primary)' }}>
              id: {videoJob.id}
            </p>
            <p className="font-mono text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
              status: {videoJob.status}
            </p>
          </div>
        ) : (
          <div className="min-h-[280px] flex flex-col items-center justify-center text-center">
            <Sparkles className="w-7 h-7 mb-3" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
            <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              {modality === 'image'
                ? 'Describe the picture you want.'
                : modality === 'video'
                  ? 'Describe the scene you want filmed.'
                  : transcribes
                    ? 'Choose an audio file to transcribe.'
                    : 'Type the words you want spoken.'}
            </p>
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

      <div
        className="border-t p-4"
        style={{ borderColor: 'var(--border-color)', background: 'var(--bg-sidebar)' }}
      >
        {transcribes ? (
          <input
            type="file"
            accept="audio/*"
            onChange={(e) => onAudioFile(e.target.files?.[0] ?? null)}
            className="w-full text-sm rounded-lg border px-3 py-2.5"
            style={{ borderColor: 'var(--composer-border)', color: 'var(--text-secondary)' }}
          />
        ) : (
          <textarea
            value={prompt}
            onChange={(e) => onPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                onRun();
              }
            }}
            rows={3}
            placeholder={
              modality === 'image'
                ? 'A brass telescope on a windowsill at dawn.'
                : modality === 'video'
                  ? 'Waves breaking over a black sand beach.'
                  : 'Say this out loud.'
            }
            className="w-full bg-transparent border rounded-lg px-3 py-2.5 text-sm resize-none focus:outline-none"
            style={{ borderColor: 'var(--composer-border)', color: 'var(--text-primary)' }}
          />
        )}

        <div className="flex items-center gap-2 mt-3">
          <button
            type="button"
            onClick={onRun}
            disabled={!canRun || busy || signedIn === false}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium transition-all duration-200 hover:brightness-110 disabled:opacity-40 disabled:hover:brightness-100"
            style={{
              background: 'var(--accent)',
              color: 'var(--accent-contrast)',
              boxShadow: '0 8px 24px -8px rgba(0, 102, 255, 0.7)',
            }}
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            {busy ? 'Working' : modality === 'image' ? 'Generate' : modality === 'video' ? 'Start the job' : transcribes ? 'Transcribe' : 'Speak'}
          </button>
        </div>
      </div>
    </div>
  );
}
