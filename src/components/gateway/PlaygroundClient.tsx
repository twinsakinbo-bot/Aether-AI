'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  ArrowUp,
  Check,
  ChevronDown,
  Code2,
  Copy,
  Image as ImageIcon,
  Layers,
  MessageSquare,
  PanelLeftOpen,
  Pencil,
  RotateCcw,
  Sliders,
  Square,
  Trash2,
  Video,
  Volume2,
  Zap,
} from 'lucide-react';
import { getSession } from '@/lib/supabase/client';
import { planCanUsePaidModels as planReachesPaidModels } from '@/lib/gateway/usage';
import { PlaygroundSidebar, type ConversationSummary, type PresetSummary } from './PlaygroundSidebar';
import { ModelSelectorModal } from './ModelSelectorModal';
import { VendorMark } from './VendorMark';
import { Markdown } from './Markdown';
import { SpeechStudio } from './SpeechStudio';
import { ImageStudio } from './ImageStudio';
import { VideoStudio } from './VideoStudio';

export interface PlaygroundModel {
  slug: string;
  displayName: string;
  description?: string | null;
  tier: string;
  isFree: boolean;
  contextWindow?: number;
  maxOutputTokens?: number;
  inputPricePerMillion?: number;
  outputPricePerMillion?: number;
  capabilities?: string[];
  /** chat, image, speech, transcription, video. */
  kind?: string;
  vendor?: string | null;
}

const GATEWAY_ENDPOINTS = [
  {
    method: 'POST',
    path: '/api/v1/chat/completions',
    label: 'OpenAI Chat Completions (Streaming, Tools, Vision)',
  },
  {
    method: 'POST',
    path: '/api/v1/messages',
    label: 'Anthropic Messages API (Claude SDK / Claude Code)',
  },
  {
    method: 'GET',
    path: '/api/v1/models',
    label: 'Model Catalog & Live Metadata',
  },
  {
    method: 'POST',
    path: '/api/v1/images/generations',
    label: 'Image Generation (FLUX / DALL-E)',
  },
  {
    method: 'POST',
    path: '/api/v1/audio/speech',
    label: 'Text-to-Speech Synthesis',
  },
  {
    method: 'POST',
    path: '/api/v1/audio/transcriptions',
    label: 'Audio Transcription (Whisper)',
  },
  {
    method: 'POST',
    path: '/api/v1/videos/generations',
    label: 'Video Generation',
  },
];

type Modality = 'chat' | 'audio' | 'image' | 'video';

const TABS: { id: Modality; label: string; icon: typeof MessageSquare }[] = [
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'audio', label: 'Speech', icon: Volume2 },
  { id: 'image', label: 'Images', icon: ImageIcon },
  { id: 'video', label: 'Video', icon: Video },
];

function belongsTo(model: PlaygroundModel, tab: Modality): boolean {
  const kind = (model.kind || 'chat').toLowerCase();
  if (tab === 'chat') return kind === 'chat' || kind === 'other';
  if (tab === 'audio') return kind === 'speech' || kind === 'transcription';
  return kind === tab;
}

interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
  model?: string;
}

function normalizeModelSelection(value?: string | null): string {
  const clean = (value || '').trim();
  const lower = clean.toLowerCase();
  if (!clean || lower === 'auto' || lower === 'aether-auto') return 'auto';
  return clean;
}

function formatThread(turns: ChatTurn[]): string {
  return turns
    .map((m) => (m.role === 'assistant' ? m.content : `> ${m.content}`))
    .join('\n\n');
}

export function PlaygroundClient({
  models: initialModels,
  mode = 'playground',
}: {
  models: PlaygroundModel[];
  mode?: 'chat' | 'playground';
}) {
  const isChatMode = mode === 'chat';
  const searchParams = useSearchParams();
  const [models, setModels] = useState<PlaygroundModel[]>(initialModels);
  const [model, setModel] = useState(() => normalizeModelSelection(searchParams.get('model')));
  const [prompt, setPrompt] = useState('');
  const [systemPrompt, setSystemPrompt] = useState('');
  const [temperature, setTemperature] = useState<number>(0.7);
  const [maxTokens, setMaxTokens] = useState<number>(16384);
  const [showSystemDrawer, setShowSystemDrawer] = useState<boolean>(false);
  const [showEndpoints, setShowEndpoints] = useState<boolean>(false);
  const [modelModalOpen, setModelModalOpen] = useState<boolean>(false);
  const [copiedSnippet, setCopiedSnippet] = useState<boolean>(false);
  const [copiedTurnIdx, setCopiedTurnIdx] = useState<number | null>(null);
  const [thread, setThread] = useState<ChatTurn[]>([]);
  const [response, setResponse] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [meta, setMeta] = useState<{ model?: string }>({});
  const [signedIn, setSignedIn] = useState<boolean | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const outputRef = useRef<HTMLDivElement | null>(null);
  const sidebarInitRef = useRef(false);
  const mountedRef = useRef(true);
  const videoPollTimerRef = useRef<number | null>(null);

  const clearVideoPoll = useCallback(() => {
    if (videoPollTimerRef.current !== null) {
      window.clearTimeout(videoPollTimerRef.current);
      videoPollTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
      clearVideoPoll();
    };
  }, [clearVideoPoll]);

  // Conversation management
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [presets, setPresets] = useState<PresetSummary[]>([]);
  const [totalTokens, setTotalTokens] = useState(0);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Modality & non-chat media state
  const [modality, setModality] = useState<Modality>('chat');
  const [mediaBusy, setMediaBusy] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [images, setImages] = useState<string[]>([]);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [transcript, setTranscript] = useState<string | null>(null);
  const [videoJob, setVideoJob] = useState<{ id: string; status: string; video?: string } | null>(null);
  const [audioFile, setAudioFile] = useState<File | null>(null);

  const paramModel = searchParams.get('model');
  useEffect(() => {
    if (!paramModel) return;
    const normalized = normalizeModelSelection(paramModel);
    setModel(normalized);
    if (!isChatMode && normalized !== 'auto') {
      const matched = models.find((m) => m.slug === normalized);
      const kind = (matched?.kind || '').toLowerCase();
      if (kind === 'image') setModality('image');
      else if (kind === 'video') setModality('video');
      else if (kind === 'speech' || kind === 'transcription') setModality('audio');
      else setModality('chat');
    }
  }, [paramModel, isChatMode, models]);

  const modelsForTab = models.filter((m) => belongsTo(m, modality));
  const selectedMediaModel = modelsForTab.find((m) => m.slug === model) ?? modelsForTab[0];
  const activeModelObj = models.find((m) => m.slug === model);
  const activeModelDisplayName =
    model === 'auto'
      ? 'Auto (Smart Router)'
      : activeModelObj?.displayName || model;
  const activeVendorBadge =
    model === 'auto'
      ? 'Aether'
      : activeModelObj?.vendor || 'Model';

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
    } catch {
      /* Optional list */
    }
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
    } catch {
      /* Optional list */
    }
  }, []);

  const openConversation = useCallback(async (id: string) => {
    abortRef.current?.abort();
    clearVideoPoll();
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
        const messages: Array<{ role: string; content: string; model?: string | null; totalTokens?: number }> =
          found?.messages ?? [];
        const loadedTurns: ChatTurn[] = messages
          .filter((m) => m.role === 'user' || m.role === 'assistant')
          .map((m) => ({
            role: m.role === 'assistant' ? 'assistant' : 'user',
            content: m.content,
            model: m.role === 'assistant' && m.model ? m.model : undefined,
          }));
        setThread(loadedTurns);
        setResponse(formatThread(loadedTurns));
        setTotalTokens(
          messages.reduce((sum, m) => sum + (typeof m.totalTokens === 'number' ? m.totalTokens : 0), 0)
        );
        if (found?.conversation?.model) setModel(normalizeModelSelection(found.conversation.model));
        if (typeof found?.conversation?.systemPrompt === 'string') {
          setSystemPrompt(found.conversation.systemPrompt);
        }
      }
    } catch {
      /* Retry on next open */
    }
  }, [clearVideoPoll]);

  useEffect(() => {
    try {
      const prefModel = localStorage.getItem('aether.pref.model');
      const prefTemp = localStorage.getItem('aether.pref.temperature');
      const prefMaxTokens = localStorage.getItem('aether.pref.maxTokens');
      if (!searchParams.get('model') && prefModel) setModel(normalizeModelSelection(prefModel));
      if (prefTemp && Number.isFinite(parseFloat(prefTemp))) {
        setTemperature(parseFloat(prefTemp));
      }
      if (prefMaxTokens && Number.isFinite(parseInt(prefMaxTokens, 10))) {
        setMaxTokens(parseInt(prefMaxTokens, 10));
      }
    } catch {
      // Ignore storage errors
    }

    getSession().then((session) => {
      setSignedIn(Boolean(session));
      if (!session?.access_token) return;

      if (!sidebarInitRef.current && typeof window !== 'undefined' && window.innerWidth >= 1024) {
        sidebarInitRef.current = true;
        setSidebarOpen(true);
      }

      fetchConversations();
      fetchPresets();

      fetch('/api/usage?days=1&limit=1', {
        headers: { Authorization: `Bearer ${session.access_token}` },
      })
        .then((res) => (res.ok ? res.json() : null))
        .then(
          (
            body: {
              data?: { quota?: { planSlug?: string; walletBalanceCents?: number } };
            } | null
          ) => {
            const plan = body?.data?.quota?.planSlug;
            const walletBalance = body?.data?.quota?.walletBalanceCents ?? 0;
            if (plan && !planReachesPaidModels(plan) && walletBalance <= 0) {
              setModels((current) => current);
            }
          }
        )
        .catch(() => {
          // Server enforces plan rules
        });
    });
  }, [fetchConversations, fetchPresets, searchParams]);

  useEffect(() => {
    outputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [response, thread.length]);

  const run = async (overrideText?: string) => {
    const text = (overrideText ?? prompt).trim();
    if (!text || streaming) return;

    setError(null);
    setStreaming(true);

    const session = await getSession();
    if (!session?.access_token) {
      setError('Sign in to use the chat workspace.');
      setStreaming(false);
      return;
    }

    const previousThread = thread;
    const nextMessages: ChatTurn[] = [...previousThread, { role: 'user', content: text }];
    if (!overrideText) setPrompt('');
    let turnModel = model === 'auto' ? '' : model;
    setThread([...nextMessages, { role: 'assistant', content: '', model: turnModel || undefined }]);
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
          messages: nextMessages.map((t) => ({ role: t.role, content: t.content })),
          systemPrompt: systemPrompt.trim() || undefined,
          temperature,
          maxTokens,
          conversationId: activeConversationId || undefined,
        }),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        const body = await res.json().catch(() => ({}));
        setError(body?.error || `The request failed with status ${res.status}.`);
        setThread(nextMessages);
        setResponse(formatThread(nextMessages));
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
                { role: 'assistant', content: assistantReply, model: turnModel || undefined },
              ];
              setThread(liveTurns);
              setResponse(formatThread(liveTurns));
            } else if (event.type === 'reasoning' && !assistantReply) {
              reasoningReply += event.content || '';
              const liveTurns: ChatTurn[] = [
                ...nextMessages,
                { role: 'assistant', content: reasoningReply, model: turnModel || undefined },
              ];
              setThread(liveTurns);
              setResponse(formatThread(liveTurns));
            } else if (event.type === 'usage') {
              if (typeof event.totalTokens === 'number' && event.totalTokens > 0) {
                turnTokens = event.totalTokens;
              }
            } else if (event.type === 'meta') {
              if (typeof event.model === 'string' && event.model) {
                turnModel = event.model;
                setMeta({ model: event.model });
                const currentText = assistantReply || reasoningReply;
                setThread([
                  ...nextMessages,
                  { role: 'assistant', content: currentText, model: turnModel },
                ]);
              }
              if (event.conversationId) setActiveConversationId(event.conversationId);
            } else if (event.type === 'done') {
              if (typeof event.model === 'string' && event.model) {
                turnModel = event.model;
                setMeta({ model: event.model });
                const currentText = assistantReply || reasoningReply;
                setThread([
                  ...nextMessages,
                  { role: 'assistant', content: currentText, model: turnModel },
                ]);
              }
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
              if (!assistantReply && !reasoningReply) {
                setThread(nextMessages);
              }
            }
          } catch {
            // Partial chunk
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
    abortRef.current?.abort();
    clearVideoPoll();
    setStreaming(false);
    setPrompt('');
    setThread([]);
    setResponse('');
    setTotalTokens(0);
    setError(null);
    setMeta({});
  };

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

    clearVideoPoll();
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
      if (data.id) {
        setVideoJob({ id: data.id, status: data.status || 'queued' });
        pollVideoJob(data.id, selectedMediaModel?.slug || '');
      }
      if (data.video) setVideoJob({ id: data.id || 'video', status: 'succeeded', video: data.video });
    } catch {
      setMediaError('The request could not be completed.');
    } finally {
      setMediaBusy(false);
    }
  };

  /** Polls a video job started from the media panel until it finishes. */
  const pollVideoJob = async (jobId: string, modelSlug: string) => {
    clearVideoPoll();
    const maxWaitMs = 10 * 60 * 1000;
    const startedAt = Date.now();

    const tick = async () => {
      if (!mountedRef.current) return;
      try {
        const session = await getSession();
        const res = await fetch(
          `/api/playground/video-status?id=${encodeURIComponent(jobId)}&model=${encodeURIComponent(modelSlug)}`,
          session?.access_token ? { headers: { Authorization: `Bearer ${session.access_token}` } } : {}
        );
        if (!mountedRef.current) return;
        if (res.status === 401 || res.status === 403 || res.status === 404) {
          setVideoJob((prev) => (prev && prev.id === jobId ? { ...prev, status: 'failed' } : prev));
          clearVideoPoll();
          return;
        }
        const payload = await res.json().catch(() => ({}));
        const data = payload.data;
        if (data?.video) {
          setVideoJob((prev) => (prev && prev.id === jobId ? { ...prev, status: 'succeeded', video: data.video } : prev));
          clearVideoPoll();
          return;
        }
        if (data?.status === 'failed' || data?.status === 'error' || data?.status === 'canceled') {
          setVideoJob((prev) => (prev && prev.id === jobId ? { ...prev, status: 'failed' } : prev));
          clearVideoPoll();
          return;
        }
        if (data?.status) {
          setVideoJob((prev) => (prev && prev.id === jobId ? { ...prev, status: data.status } : prev));
        }
      } catch {
        // A missed poll is not fatal.
      }
      if (!mountedRef.current) return;
      if (Date.now() - startedAt < maxWaitMs) {
        videoPollTimerRef.current = window.setTimeout(tick, 5000);
      } else {
        setVideoJob((prev) => (prev && prev.id === jobId ? { ...prev, status: 'failed' } : prev));
        clearVideoPoll();
      }
    };

    void tick();
  };

  return (
    <div className="flex flex-1 min-h-0 relative pb-0">
      {/* Two-Pane Model Selector Modal */}
      <ModelSelectorModal
        open={modelModalOpen}
        models={modelsForTab}
        selectedSlug={model}
        allowAuto={modality === 'chat'}
        onSelect={(slug) => setModel(slug)}
        onClose={() => setModelModalOpen(false)}
      />

      {/* Conversations Sidebar (Desktop Inline & Mobile Slide-Over) */}
      {sidebarOpen && signedIn && (modality === 'chat' || isChatMode) && (
        <>
          <div
            className="lg:hidden fixed inset-0 z-40 bg-black/60 backdrop-blur-[1px]"
            onClick={() => setSidebarOpen(false)}
            aria-hidden="true"
          />
          <div className="fixed inset-y-0 left-0 z-50 flex lg:static lg:z-auto h-full shadow-2xl lg:shadow-none">
            <PlaygroundSidebar
              conversations={conversations}
              activeId={activeConversationId}
              presets={presets}
              onOpen={(id) => {
                void openConversation(id);
                if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                  setSidebarOpen(false);
                }
              }}
              onNew={() => {
                setActiveConversationId(null);
                reset();
                if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                  setSidebarOpen(false);
                }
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
              onDeleteAll={async () => {
                const session = await getSession();
                if (!session?.access_token) return;
                const ids = conversations.map((c) => c.id);
                await Promise.all(
                  ids.map((id) =>
                    fetch(`/api/playground/conversations/${id}`, {
                      method: 'DELETE',
                      headers: { Authorization: `Bearer ${session.access_token}` },
                    }).catch(() => null)
                  )
                );
                setActiveConversationId(null);
                reset();
                fetchConversations();
              }}
              onUsePreset={(preset) => {
                setModality('chat');
                setSystemPrompt(preset.systemPrompt);
                setShowSystemDrawer(true);
                if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                  setSidebarOpen(false);
                }
              }}
              onSavePreset={async () => {
                const textToSave = systemPrompt.trim() || prompt.trim();
                if (!textToSave) {
                  setError('Write a system prompt before saving a preset.');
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
          </div>
        </>
      )}

      {/* Main Workspace Stage */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        {/* Top Toolbar: Model Picker Pill + Modality Pills + System Prompt & Endpoints */}
        <div
          className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-5 py-2.5 border-b shrink-0"
          style={{ borderColor: 'var(--border-color)', background: 'var(--bg-sidebar)' }}
        >
          <div className="flex items-center gap-2 min-w-0">
            {signedIn && !sidebarOpen && (modality === 'chat' || isChatMode) && (
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="p-2 rounded-lg border transition-colors hover:bg-[var(--bg-surface)]"
                style={{ borderColor: 'var(--border-color)', color: 'var(--text-muted)' }}
                title="Open conversations"
                aria-label="Open conversations"
              >
                <PanelLeftOpen className="w-4 h-4" strokeWidth={1.5} />
              </button>
            )}

            {modality === 'chat' ? (
              /* Primary Model Trigger Pill */
              <button
                type="button"
                onClick={() => setModelModalOpen(true)}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors hover:border-[var(--accent)] max-w-[230px] sm:max-w-[320px]"
                style={{
                  borderColor: 'var(--border-color)',
                  background: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                }}
              >
                <span
                  className="px-1.5 py-0.5 rounded text-[10px] font-mono shrink-0"
                  style={{
                    background: 'var(--accent-subtle)',
                    color: 'var(--accent)',
                  }}
                >
                  {activeVendorBadge}
                </span>
                <span className="truncate font-medium">{activeModelDisplayName}</span>
                <ChevronDown className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} />
              </button>
            ) : modality === 'audio' ? (
              <div className="flex items-center gap-2 px-1 py-1">
                <Volume2 className="w-4 h-4" strokeWidth={1.5} style={{ color: 'var(--accent)' }} aria-hidden="true" />
                <span className="font-display font-medium text-sm">Speech studio</span>
              </div>
            ) : modality === 'image' ? (
              <div className="flex items-center gap-2 px-1 py-1">
                <ImageIcon className="w-4 h-4" strokeWidth={1.5} style={{ color: 'var(--accent)' }} aria-hidden="true" />
                <span className="font-display font-medium text-sm">Image studio</span>
              </div>
            ) : (
              <div className="flex items-center gap-2 px-1 py-1">
                <Video className="w-4 h-4" strokeWidth={1.5} style={{ color: 'var(--accent)' }} aria-hidden="true" />
                <span className="font-display font-medium text-sm">Video studio</span>
              </div>
            )}
          </div>

          {/* Right Toolbar: Modality Switcher + System Prompt + API Code */}
          <div className="flex flex-wrap items-center gap-1.5">
            {!isChatMode && (
              <div
                role="tablist"
                aria-label="Modality"
                className="inline-flex items-center rounded-lg border p-0.5"
                style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}
              >
                {TABS.map((tab) => {
                  const active = modality === tab.id;
                  const Icon = tab.icon;
                  return (
                    <button
                      key={tab.id}
                      role="tab"
                      type="button"
                      aria-selected={active}
                      onClick={() => switchModality(tab.id)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors"
                      style={{
                        background: active ? 'var(--bg-surface)' : 'transparent',
                        color: active ? 'var(--accent)' : 'var(--text-muted)',
                      }}
                    >
                      <Icon className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                      <span className="hidden sm:inline">{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {modality === 'chat' && (
              <button
                type="button"
                onClick={() => setShowSystemDrawer((v) => !v)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors"
                style={{
                  borderColor: showSystemDrawer ? 'var(--accent)' : 'var(--border-color)',
                  background: showSystemDrawer ? 'var(--accent-subtle)' : 'var(--bg-surface)',
                  color: showSystemDrawer ? 'var(--accent)' : 'var(--text-secondary)',
                }}
              >
                <Sliders className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                <span className="hidden sm:inline">Parameters &amp; system</span>
                <span
                  className="font-mono text-[10px] tabular-nums px-1.5 py-0.5 rounded border"
                  style={{
                    borderColor: 'var(--border-color)',
                    background: 'var(--bg-main)',
                    color: 'var(--text-muted)',
                  }}
                >
                  {maxTokens >= 1024 ? `${Math.round(maxTokens / 1024)}k` : maxTokens}
                </span>
              </button>
            )}

            {isChatMode ? (
              <Link
                href="/playground"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors hover:border-[var(--accent)]"
                style={{
                  borderColor: 'var(--border-color)',
                  background: 'var(--bg-surface)',
                  color: 'var(--text-secondary)',
                }}
                title="Open API Playground & Multimodal Studios"
              >
                <Layers className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                <span className="hidden sm:inline">API studio</span>
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => setShowEndpoints((v) => !v)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors"
                style={{
                  borderColor: showEndpoints ? 'var(--accent)' : 'var(--border-color)',
                  background: showEndpoints ? 'var(--accent-subtle)' : 'var(--bg-surface)',
                  color: showEndpoints ? 'var(--accent)' : 'var(--text-secondary)',
                }}
                title="API Endpoints & cURL"
              >
                <Code2 className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                <span className="hidden md:inline">Endpoints</span>
              </button>
            )}
          </div>
        </div>

        {/* Collapsible System Prompt & Generation Parameters Drawer */}
        {showSystemDrawer && modality === 'chat' && (
          <div
            className="border-b px-4 sm:px-6 py-4 space-y-3"
            style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
          >
            <div className="grid grid-cols-1 lg:grid-cols-[1fr_280px] gap-4">
              <div>
                <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-muted)' }}>
                  System prompt instructions
                </label>
                <textarea
                  value={systemPrompt}
                  onChange={(e) => setSystemPrompt(e.target.value)}
                  rows={2}
                  placeholder="You are a concise senior systems engineer"
                  className="w-full rounded-lg border px-3 py-2 text-xs resize-none focus:outline-none"
                  style={{
                    borderColor: 'var(--border-color)',
                    background: 'var(--bg-main)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div
                  className="rounded-xl border p-2.5"
                  style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}
                >
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span style={{ color: 'var(--text-muted)' }}>Temperature</span>
                    <span className="font-mono tabular-nums">{temperature.toFixed(1)}</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={2}
                    step={0.1}
                    value={temperature}
                    onChange={(e) => setTemperature(parseFloat(e.target.value))}
                    className="w-full accent-[var(--accent)]"
                  />
                </div>

                <div
                  className="rounded-xl border p-2.5"
                  style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}
                >
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span style={{ color: 'var(--text-muted)' }}>Max tokens</span>
                    <span className="font-mono font-medium tabular-nums">{maxTokens.toLocaleString()}</span>
                  </div>
                  <input
                    type="range"
                    min={1024}
                    max={32768}
                    step={1024}
                    value={maxTokens}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      setMaxTokens(val);
                      try {
                        localStorage.setItem('aether.pref.maxTokens', String(val));
                      } catch {}
                    }}
                    className="w-full accent-[var(--accent)]"
                  />
                  <div className="flex items-center justify-between gap-1 mt-2">
                    {[4096, 8192, 16384, 32768].map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => {
                          setMaxTokens(t);
                          try {
                            localStorage.setItem('aether.pref.maxTokens', String(t));
                          } catch {}
                        }}
                        className="px-2 py-0.5 text-[10px] font-mono tabular-nums rounded border transition-colors"
                        style={
                          maxTokens === t
                            ? {
                                borderColor: 'var(--accent)',
                                color: 'var(--accent)',
                                background: 'var(--accent-subtle)',
                              }
                            : {
                                borderColor: 'var(--border-color)',
                                color: 'var(--text-muted)',
                              }
                        }
                      >
                        {t >= 1024 ? `${t / 1024}k` : t}
                      </button>
                    ))}
                  </div>
                  <p className="text-[11px] mt-1.5 leading-snug" style={{ color: 'var(--text-muted)' }}>
                    Reasoning models reserve tokens for internal thinking. 16k+ prevents truncation.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Collapsible Endpoints & Code Drawer */}
        {!isChatMode && showEndpoints && (
          <div
            className="border-b px-4 sm:px-6 py-4 space-y-3"
            style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-medium" style={{ color: 'var(--accent)' }}>
                Gateway endpoints &amp; cURL snippet ({model})
              </div>
              <button
                type="button"
                onClick={() => {
                  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://obasi-ai.vercel.app';
                  const snippet = `curl ${origin}/api/v1/chat/completions \\\n  -H "Authorization: Bearer aether_live_YOUR_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d '${JSON.stringify({ model, temperature, max_tokens: maxTokens, messages: [{ role: 'user', content: prompt.trim() || 'Hello' }] })}'`;
                  navigator.clipboard.writeText(snippet);
                  setCopiedSnippet(true);
                  setTimeout(() => setCopiedSnippet(false), 1800);
                }}
                className="btn btn-sm inline-flex items-center gap-1.5"
              >
                {copiedSnippet ? <Check className="w-3.5 h-3.5" strokeWidth={1.5} /> : <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />}
                {copiedSnippet ? 'Copied cURL' : `Copy cURL for ${model}`}
              </button>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2">
              {GATEWAY_ENDPOINTS.map((ep) => (
                <div
                  key={ep.path}
                  className="rounded-xl border px-3 py-2 text-xs"
                  style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}
                >
                  <div className="flex items-center gap-1.5 font-mono">
                    <span
                      className="px-1.5 py-0.5 rounded text-[10px] font-medium"
                      style={{
                        background: ep.method === 'GET' ? 'var(--success-subtle)' : 'var(--accent-subtle)',
                        color: ep.method === 'GET' ? 'var(--success)' : 'var(--accent)',
                      }}
                    >
                      {ep.method}
                    </span>
                    <span className="truncate font-medium">{ep.path}</span>
                  </div>
                  <p className="mt-1 text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                    {ep.label}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Stage Content */}
        {modality === 'audio' ? (
          <SpeechStudio
            models={models}
            selectedModel={model}
            onSelectModel={(m) => setModel(m)}
          />
        ) : modality === 'image' ? (
          <ImageStudio
            models={models}
            selectedModel={model}
            onSelectModel={(m) => setModel(m)}
          />
        ) : modality === 'video' ? (
          <VideoStudio
            models={models}
            selectedModel={model}
            onSelectModel={(m) => setModel(m)}
          />
        ) : (
          <div className="flex-1 flex flex-col min-h-0">
            {/* Scrollable Conversation Thread */}
            <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6">
              <div className="max-w-3xl mx-auto space-y-6">
                {thread.length === 0 && !streaming && !error ? (
                  <div className="min-h-[42vh] flex flex-col items-center justify-center text-center px-4">
                    <div
                      className="w-11 h-11 rounded-xl border flex items-center justify-center mb-4"
                      style={{
                        borderColor: 'var(--border-color)',
                        background: 'var(--bg-surface)',
                      }}
                    >
                      {model === 'auto' ? (
                        <Zap className="w-4 h-4" strokeWidth={1.5} style={{ color: 'var(--accent)' }} />
                      ) : (
                        <VendorMark vendor={activeModelObj?.vendor || 'Other'} size={22} />
                      )}
                    </div>
                    <h2 className="font-display text-lg sm:text-xl font-medium tracking-[-0.015em]">
                      Chat with {activeModelDisplayName}
                    </h2>
                    <p className="text-xs sm:text-sm mt-1.5 max-w-md" style={{ color: 'var(--text-muted)' }}>
                      {activeModelObj?.description ||
                        'Ask a coding, reasoning, or systems architecture question below, or click the model pill to inspect and switch models.'}
                    </p>

                    <div className="mt-6 flex flex-wrap justify-center gap-2">
                      {[
                        'Write a fast TypeScript token bucket rate limiter',
                        'Explain how multi-provider failover works',
                        'Build a responsive glass card component in Tailwind CSS',
                      ].map((starter) => (
                        <button
                          key={starter}
                          type="button"
                          onClick={() => void run(starter)}
                          className="px-3 py-2 rounded-lg border text-xs transition-colors hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
                          style={{
                            borderColor: 'var(--border-color)',
                            background: 'var(--bg-surface)',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          {starter}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  thread.map((turn, idx) => {
                    if (turn.role === 'user') {
                      return (
                        <div key={idx} className="flex flex-col items-end gap-1.5">
                          <div
                            className="max-w-[85%] sm:max-w-[75%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap"
                            style={{
                              background: 'var(--bg-surface)',
                              border: '1px solid var(--border-color)',
                              color: 'var(--text-primary)',
                            }}
                          >
                            {turn.content}
                          </div>
                          <div className="flex items-center gap-1 pr-1" style={{ color: 'var(--text-muted)' }}>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText(turn.content);
                                setCopiedTurnIdx(idx);
                                setTimeout(() => setCopiedTurnIdx(null), 1500);
                              }}
                              className="p-1 rounded-md hover:bg-[var(--bg-surface)] transition-colors"
                              title="Copy message"
                            >
                              {copiedTurnIdx === idx ? (
                                <Check className="w-3.5 h-3.5" strokeWidth={1.5} />
                              ) : (
                                <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => setPrompt(turn.content)}
                              className="p-1 rounded-md hover:bg-[var(--bg-surface)] transition-colors"
                              title="Edit message"
                            >
                              <Pencil className="w-3.5 h-3.5" strokeWidth={1.5} />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const next = thread.filter((_, i) => i !== idx);
                                setThread(next);
                                setResponse(formatThread(next));
                              }}
                              className="p-1 rounded-md hover:bg-[var(--bg-surface)] transition-colors"
                              title="Remove turn"
                            >
                              <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                            </button>
                          </div>
                        </div>
                      );
                    }

                    const turnModelSlug =
                      turn.model || (idx === thread.length - 1 ? meta.model : undefined);
                    const turnModelObj = turnModelSlug
                      ? models.find((m) => m.slug === turnModelSlug)
                      : activeModelObj;
                    const turnLabel =
                      turnModelObj?.displayName || turnModelSlug || activeModelDisplayName;

                    return (
                      <div key={idx} className="flex items-start gap-3">
                        <div
                          className="w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 mt-0.5"
                          style={{
                            borderColor: 'var(--border-color)',
                            background: 'var(--bg-surface)',
                          }}
                        >
                          {turnModelObj?.vendor ? (
                            <VendorMark vendor={turnModelObj.vendor} size={18} />
                          ) : model === 'auto' ? (
                            <Zap className="w-4 h-4" strokeWidth={1.5} style={{ color: 'var(--accent)' }} />
                          ) : (
                            <VendorMark vendor={activeModelObj?.vendor || 'Other'} size={18} />
                          )}
                        </div>
                        <div className="min-w-0 flex-1 space-y-2">
                          <div className="flex items-center gap-2 text-xs">
                            <span className="font-medium truncate">{turnLabel}</span>
                            {model === 'auto' && turnModelSlug && turnModelSlug !== turnLabel && (
                              <span
                                className="font-mono text-[11px] truncate hidden sm:inline"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                {turnModelSlug}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText(turn.content);
                                setCopiedTurnIdx(idx);
                                setTimeout(() => setCopiedTurnIdx(null), 1500);
                              }}
                              className="ml-auto inline-flex items-center gap-1 text-[11px] shrink-0"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {copiedTurnIdx === idx ? (
                                <Check className="w-3 h-3" strokeWidth={1.5} />
                              ) : (
                                <Copy className="w-3 h-3" strokeWidth={1.5} />
                              )}
                              {copiedTurnIdx === idx ? 'Copied' : 'Copy'}
                            </button>
                          </div>
                          <Markdown
                            content={turn.content}
                            streaming={streaming && idx === thread.length - 1}
                          />
                        </div>
                      </div>
                    );
                  })
                )}

                {/* Response Failed Alert Banner */}
                {error && (
                  <div
                    role="alert"
                    className="flex items-start gap-3 rounded-2xl border p-4"
                    style={{
                      borderColor: 'color-mix(in srgb, var(--danger) 35%, var(--border-color))',
                      background: 'var(--danger-subtle)',
                    }}
                  >
                    <span
                      className="w-8 h-8 rounded-full flex items-center justify-center shrink-0"
                      style={{ background: 'var(--danger-subtle)', color: 'var(--danger)' }}
                    >
                      <AlertTriangle className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-medium" style={{ color: 'var(--danger)' }}>
                        Response failed
                      </div>
                      <p className="text-sm mt-0.5" style={{ color: 'var(--text-primary)' }}>
                        {error}
                      </p>
                    </div>
                  </div>
                )}

                <div ref={outputRef} />
              </div>
            </div>

            {/* Bottom Floating Composer */}
            <div className="px-3 sm:px-6 pb-3 pt-2 shrink-0">
              <div className="max-w-3xl mx-auto">
                <div
                  className="rounded-2xl border p-3 shadow-xl"
                  style={{
                    borderColor: 'var(--border-color)',
                    background: 'var(--bg-surface)',
                  }}
                >
                  <textarea
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void run();
                      }
                    }}
                    rows={2}
                    placeholder="Message Aether (Shift+Enter for new line)"
                    className="w-full bg-transparent text-sm resize-none focus:outline-none px-1"
                    style={{ color: 'var(--text-primary)' }}
                  />

                  <div className="flex items-center justify-between gap-2 pt-2 mt-1 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={reset}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs transition-colors hover:bg-[var(--bg-main)]"
                        style={{ color: 'var(--text-muted)' }}
                        title="Clear conversation"
                      >
                        <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                        <span className="hidden sm:inline">Clear</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      {/* Quick parameter pill (deduplicated from top model picker) */}
                      <button
                        type="button"
                        onClick={() => setShowSystemDrawer((v) => !v)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-mono tabular-nums transition-colors hover:bg-[var(--bg-main)]"
                        style={{
                          color: showSystemDrawer ? 'var(--accent)' : 'var(--text-muted)',
                        }}
                        aria-label="Toggle generation parameters"
                        title="Toggle generation parameters & system prompt"
                      >
                        <Sliders className="w-3 h-3 shrink-0" strokeWidth={1.5} aria-hidden="true" />
                        <span>temp {temperature.toFixed(1)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{maxTokens >= 1024 ? `${Math.round(maxTokens / 1024)}k` : maxTokens}</span>
                      </button>

                      {streaming ? (
                        <button
                          type="button"
                          onClick={stop}
                          className="w-8 h-8 rounded-full flex items-center justify-center transition-opacity hover:opacity-90"
                          style={{ background: 'var(--danger)', color: '#ffffff' }}
                          aria-label="Stop generation"
                        >
                          <Square className="w-3.5 h-3.5" strokeWidth={1.5} />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void run()}
                          disabled={!prompt.trim()}
                          className="w-8 h-8 rounded-full flex items-center justify-center transition-colors disabled:opacity-35"
                          style={{
                            background: prompt.trim() ? 'var(--accent)' : 'var(--bg-main)',
                            color: prompt.trim() ? 'var(--accent-contrast)' : 'var(--text-muted)',
                          }}
                          aria-label="Send message"
                        >
                          <ArrowUp className="w-4 h-4" strokeWidth={1.5} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Footer Caption */}
                <div
                  className="mt-2 flex flex-wrap items-center justify-between gap-2 px-2 text-[11px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <span>
                    {activeModelDisplayName} · AI can make mistakes. Check important information.
                  </span>
                  <span className="font-mono tabular-nums">
                    {totalTokens.toLocaleString('en-US')} tokens in this chat
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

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
  videoJob: { id: string; status: string; video?: string } | null;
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
      className="max-w-3xl mx-auto rounded-2xl border overflow-hidden"
      style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
    >
      <div className="min-h-[320px] p-5 sm:p-6 flex flex-col justify-center">
        {images.length === 0 && !audioUrl && transcript === null && !videoJob && !busy && !error ? (
          <div className="text-center py-12">
            <Zap
              className="w-5 h-5 mb-3 mx-auto"
              strokeWidth={1.5}
              style={{ color: 'var(--text-muted)' }}
              aria-hidden="true"
            />
            <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              { !model
                ? `No ${modality} model is published yet.`
                : transcribes
                  ? 'Choose an audio file below to transcribe it.'
                  : modality === 'audio'
                    ? 'Enter the text you want read aloud.'
                    : `Describe the ${modality} you want to generate.`}
            </p>
          </div>
        ) : null}

        {busy && (
          <p className="text-sm text-center py-12" style={{ color: 'var(--text-secondary)' }}>
            Generating with {model?.displayName}
          </p>
        )}

        {images.length > 0 && (
          <div className="grid sm:grid-cols-2 gap-4">
            {images.map((src, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={i}
                src={src}
                alt={prompt}
                className="w-full rounded-xl border"
                style={{ borderColor: 'var(--border-color)' }}
              />
            ))}
          </div>
        )}

        {audioUrl && (
          <div className="py-8 flex flex-col items-center gap-3">
            <audio controls src={audioUrl} className="w-full max-w-md" />
          </div>
        )}

        {transcript !== null && (
          <p className="text-sm leading-relaxed whitespace-pre-wrap">{transcript}</p>
        )}

        {videoJob && (
          <div
            className="rounded-xl border p-4 text-sm space-y-2"
            style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}
          >
            <p className="font-mono text-xs" style={{ color: 'var(--text-muted)' }}>
              Job {videoJob.id} &mdash; <span className="font-mono">{videoJob.status}</span>
            </p>
            {videoJob.video ? (
              <video
                src={videoJob.video}
                controls
                autoPlay
                loop
                muted
                playsInline
                className="w-full max-h-[420px] rounded-lg"
              />
            ) : videoJob.status === 'failed' ? (
              <p style={{ color: 'var(--text-secondary)' }}>The render failed on the backend.</p>
            ) : (
              <p style={{ color: 'var(--text-secondary)' }}>
                Rendering on the backend. This updates as the job progresses.
              </p>
            )}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-xl border p-3.5 text-sm"
            style={{
              borderColor: 'color-mix(in srgb, var(--danger) 35%, var(--border-color))',
              background: 'var(--danger-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.5} style={{ color: 'var(--danger)' }} />
            <span>{error}</span>
          </div>
        )}
      </div>

      <div
        className="border-t p-4 space-y-3"
        style={{ borderColor: 'var(--border-color)', background: 'var(--bg-sidebar)' }}
      >
        {transcribes ? (
          <input
            type="file"
            accept="audio/*"
            onChange={(e) => onAudioFile(e.target.files?.[0] ?? null)}
            className="block w-full text-xs"
            style={{ color: 'var(--text-secondary)' }}
          />
        ) : (
          <textarea
            value={prompt}
            onChange={(e) => onPrompt(e.target.value)}
            rows={3}
            placeholder={
              modality === 'audio'
                ? 'The text to speak aloud.'
                : `Describe the ${modality} you want.`
            }
            className="w-full bg-transparent border rounded-lg px-3 py-2.5 text-sm resize-none focus:outline-none"
            style={{ borderColor: 'var(--composer-border)', color: 'var(--text-primary)' }}
          />
        )}

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onRun}
            disabled={!canRun || busy || !model || signedIn === false}
            className="btn btn-accent btn-sm inline-flex items-center gap-2"
          >
            <ArrowUp className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
            {transcribes ? 'Transcribe' : modality === 'audio' ? 'Speak' : 'Generate'}
          </button>

          {model && (
            <span className="text-xs font-mono ml-auto" style={{ color: 'var(--text-muted)' }}>
              {model.slug}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
