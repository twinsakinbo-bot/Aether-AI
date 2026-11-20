'use client';

import { useState, useRef, useEffect } from 'react';
import {
  ArrowUp,
  Download,
  Maximize2,
  Copy,
  Check,
  Search,
  LayoutGrid,
  List,
  Loader2,
  ChevronDown,
  X,
  Film,
  Clapperboard,
} from 'lucide-react';
import { getSession } from '@/lib/supabase/client';
import type { PlaygroundModel } from './PlaygroundClient';

export interface GeneratedVideoItem {
  id: string;
  prompt: string;
  aspectRatio: string;
  duration: string;
  modelSlug: string;
  modelName: string;
  style: string;
  url: string;
  thumbnailUrl?: string;
  createdAt: number;
  /** The backend job id while the video is still being made. */
  jobId?: string;
  /** "queued" | "processing" | "succeeded" | "failed". */
  status?: string;
}

const VIDEO_ASPECTS = [
  { id: '16:9', label: '16:9', sub: 'Landscape (1280×720)', class: 'aspect-video' },
  { id: '9:16', label: '9:16', sub: 'Portrait / Reels (720×1280)', class: 'aspect-[9/16]' },
  { id: '1:1', label: '1:1', sub: 'Square (1024×1024)', class: 'aspect-square' },
  { id: '4:3', label: '4:3', sub: 'Standard (1024×768)', class: 'aspect-[4/3]' },
];

const VIDEO_STYLES = [
  'Cinematic',
  'Photorealistic',
  'Drone Aerial',
  'Anime 60fps',
  '3D Pixar Style',
  'Cyberpunk Neon',
  'Slow Motion',
  'Vintage 35mm',
];

const STARTER_VIDEOS = [
  {
    title: 'Fjord Drone Flyover',
    prompt: 'Cinematic slow-motion drone shot gliding over emerald misty fjords at sunrise, crystal clear water, 4k 60fps',
    aspect: '16:9',
  },
  {
    title: 'Neo-Tokyo Cruising',
    prompt: 'Sleek cyberpunk hovercar gliding through rain-slicked Tokyo neon streets at night, volumetric lighting, reflections',
    aspect: '16:9',
  },
  {
    title: 'Deep Sea Bioluminescence',
    prompt: 'Bioluminescent jellyfish drifting gracefully through deep dark ocean trench, glowing electric blue and violet particles',
    aspect: '1:1',
  },
  {
    title: 'Fashion Runway Walk',
    prompt: 'High fashion model in futuristic iridescent fabric walking down a mirrored runway under dramatic spotlights',
    aspect: '9:16',
  },
];

// Sample high-quality open video demo clips (public domain/royalty-free webm/mp4)


export function VideoStudio({
  models,
  selectedModel,
  onSelectModel,
}: {
  models: PlaygroundModel[];
  selectedModel: string;
  onSelectModel: (slug: string) => void;
}) {
  const [prompt, setPrompt] = useState('');
  const [aspectRatio, setAspectRatio] = useState('16:9');
  const [duration, setDuration] = useState('5s');
  const [aspectPickerOpen, setAspectPickerOpen] = useState(false);
  const [durationPickerOpen, setDurationPickerOpen] = useState(false);
  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const [stylePickerOpen, setStylePickerOpen] = useState(false);
  const [selectedStyle, setSelectedStyle] = useState('Cinematic');
  const [searchQuery, setSearchQuery] = useState('');
  const [isGrid, setIsGrid] = useState(false);

  const [generating, setGenerating] = useState(false);
  const [generatingPrompt, setGeneratingPrompt] = useState('');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const [videos, setVideos] = useState<GeneratedVideoItem[]>([]);
  const [lightboxVideo, setLightboxVideo] = useState<GeneratedVideoItem | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const mountedRef = useRef(true);
  const pollTimersRef = useRef<Map<string, number>>(new Map());

  // Filter video models
  const videoModels = models.filter(
    (m) =>
      m.kind === 'video' ||
      (m.capabilities && m.capabilities.includes('video')) ||
      m.slug.toLowerCase().includes('video') ||
      m.slug.toLowerCase().includes('wan') ||
      m.slug.toLowerCase().includes('kling') ||
      m.slug.toLowerCase().includes('veo') ||
      m.slug.toLowerCase().includes('seedance')
  );

  const activeModelObj =
    videoModels.find((m) => m.slug === selectedModel) || videoModels[0];

  const activeModelDisplayName = activeModelObj?.displayName || 'Video model';

  /** Writes the updated list to storage, keeping it in sync after polls. */
  const persistVideos = (items: GeneratedVideoItem[]) => {
    try {
      localStorage.setItem('aether.videos.history', JSON.stringify(items.slice(0, 30)));
    } catch {}
  };

  const prependVideo = (item: GeneratedVideoItem) => {
    setVideos((prev) => {
      const next = [item, ...prev];
      persistVideos(next);
      return next;
    });
  };

  const clearPollTimer = (id: string) => {
    const existing = pollTimersRef.current.get(id);
    if (existing !== undefined) {
      window.clearTimeout(existing);
      pollTimersRef.current.delete(id);
    }
  };

  /** Polls a running job until the backend reports the file or a failure. */
  const pollJob = (item: GeneratedVideoItem) => {
    if (!item.jobId || pollTimersRef.current.has(item.id)) return;
    const startedAt = item.createdAt || Date.now();
    const maxWaitMs = 10 * 60 * 1000; // ten minutes

    const markFailed = () => {
      clearPollTimer(item.id);
      if (!mountedRef.current) return;
      setVideos((prev) => {
        const next = prev.map((v) => (v.id === item.id ? { ...v, status: 'failed' } : v));
        persistVideos(next);
        return next;
      });
    };

    const tick = async () => {
      if (!mountedRef.current) return;
      try {
        const session = await getSession();
        const token = session?.access_token;
        const res = await fetch(
          `/api/playground/video-status?id=${encodeURIComponent(item.jobId || '')}&model=${encodeURIComponent(item.modelSlug)}`,
          { headers: token ? { Authorization: `Bearer ${token}` } : {} }
        );
        if (!mountedRef.current) return;

        if (res.status === 401 || res.status === 403 || res.status === 404) {
          if (res.status === 401 || res.status === 403) {
            setError('Sign in to check video render status.');
          }
          markFailed();
          return;
        }

        const payload = await res.json().catch(() => ({}));
        const data = payload.data;

        if (data?.video) {
          clearPollTimer(item.id);
          setVideos((prev) => {
            const next = prev.map((v) =>
              v.id === item.id ? { ...v, url: data.video, status: 'succeeded' } : v
            );
            persistVideos(next);
            return next;
          });
          return;
        }

        if (data?.status === 'failed' || data?.status === 'error' || data?.status === 'canceled') {
          markFailed();
          return;
        }

        // Still running. Show the latest status and keep waiting.
        if (data?.status) {
          setVideos((prev) =>
            prev.map((v) =>
              v.id === item.id ? { ...v, status: data.status } : v
            )
          );
        }
      } catch {
        // A missed poll is not fatal; the next one may land.
      }

      if (!mountedRef.current) return;
      if (Date.now() - startedAt > maxWaitMs) {
        markFailed();
        return;
      }

      const handle = window.setTimeout(tick, 5000);
      pollTimersRef.current.set(item.id, handle);
    };

    void tick();
  };

  // Load history from localStorage and resume any in-flight jobs
  useEffect(() => {
    mountedRef.current = true;
    try {
      const saved = localStorage.getItem('aether.videos.history');
      if (saved) {
        const parsed = JSON.parse(saved) as GeneratedVideoItem[];
        if (Array.isArray(parsed)) {
          setVideos(parsed);
          for (const item of parsed) {
            if (
              item.jobId &&
              !item.url &&
              item.status !== 'succeeded' &&
              item.status !== 'failed'
            ) {
              pollJob(item);
            }
          }
        }
      }
    } catch {}

    const timers = pollTimersRef.current;
    return () => {
      mountedRef.current = false;
      for (const handle of timers.values()) {
        window.clearTimeout(handle);
      }
      timers.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Timer while generating
  useEffect(() => {
    if (generating) {
      setElapsedSeconds(0);
      timerRef.current = setInterval(() => {
        setElapsedSeconds((s) => s + 1);
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [generating]);

  const handleGenerate = async (customPrompt?: string) => {
    const textToRun = (customPrompt || prompt).trim();
    if (!textToRun || generating) return;

    const chosenModelSlug = activeModelObj?.slug || '';
    if (!chosenModelSlug) {
      setError('No video model is currently available.');
      return;
    }

    setGenerating(true);
    setGeneratingPrompt(textToRun);
    setError(null);

    const session = await getSession();
    const token = session?.access_token;

    const fullPrompt = `${textToRun}, ${selectedStyle.toLowerCase()} style, high quality video`;

    const itemId = `video-${Date.now()}`;
    const pendingItem: GeneratedVideoItem = {
      id: itemId,
      prompt: textToRun,
      aspectRatio,
      duration,
      modelSlug: chosenModelSlug,
      modelName: activeModelDisplayName,
      style: selectedStyle,
      url: '',
      createdAt: Date.now(),
      status: 'queued',
    };

    try {
      const res = await fetch('/api/playground/media', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          kind: 'video',
          model: chosenModelSlug,
          prompt: fullPrompt,
          size: aspectRatio,
        }),
      });

      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(payload?.error || `The request failed with status ${res.status}.`);
        return;
      }

      const data = payload.data || {};

      // Some backends answer with the finished file straight away.
      if (data.video) {
        prependVideo({ ...pendingItem, url: data.video, status: 'succeeded' });
        setPrompt('');
        return;
      }

      // The usual answer is a job id, which is polled until it lands.
      const jobId = data.id;
      if (!jobId) {
        setError('The backend did not start a video job. Try again.');
        return;
      }

      const jobItem: GeneratedVideoItem = { ...pendingItem, jobId: String(jobId), status: data.status || 'queued' };
      prependVideo(jobItem);
      setPrompt('');

      // Poll the job until it finishes. The poll runs in the background so
      // the studio stays usable while the render is in flight.
      pollJob(jobItem);
    } catch (err: unknown) {
      setError('The video could not be started. Check the connection and try again.');
      console.warn('Video generation failed:', err);
    } finally {
      setGenerating(false);
    }
  };

  const copyUrl = (item: GeneratedVideoItem) => {
    navigator.clipboard.writeText(item.url);
    setCopiedId(item.id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const downloadVideo = (item: GeneratedVideoItem) => {
    try {
      const a = document.createElement('a');
      a.href = item.url;
      a.download = `aether-${item.id}.mp4`;
      a.target = '_blank';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch {}
  };

  const filteredVideos = videos.filter((v) =>
    searchQuery ? v.prompt.toLowerCase().includes(searchQuery.toLowerCase()) : true
  );

  return (
    <div className="flex-1 flex flex-col min-h-0 relative">
      {/* Filter & View Bar for Video Studio */}
      <div
        className="px-4 sm:px-6 py-2 border-b flex items-center justify-between gap-3 shrink-0"
        style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-main)' }}
      >
        <div className="flex items-center gap-2 text-xs font-medium min-w-0 tabular-nums" style={{ color: 'var(--text-secondary)' }}>
          <span className="whitespace-nowrap shrink-0">
            {filteredVideos.length} {filteredVideos.length === 1 ? 'clip' : 'clips'}
          </span>
          <span className="shrink-0" style={{ color: 'var(--text-muted)' }}>·</span>
          <span className="font-mono text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
            {activeModelDisplayName}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Search box */}
          <div
            className="flex items-center gap-1.5 h-8 px-2.5 rounded-lg border text-xs"
            style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
          >
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.5} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search prompts"
              className="bg-transparent focus:outline-none text-xs w-24 sm:w-44 text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="w-3 h-3" strokeWidth={1.5} />
              </button>
            )}
          </div>

          {/* Grid vs Stream toggle */}
          <button
            type="button"
            onClick={() => setIsGrid((g) => !g)}
            className="p-1.5 rounded-lg border text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
            style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
            title={isGrid ? 'Switch to stream view' : 'Switch to grid view'}
            aria-label={isGrid ? 'Switch to stream view' : 'Switch to grid view'}
          >
            {isGrid ? <List className="w-4 h-4" strokeWidth={1.5} /> : <LayoutGrid className="w-4 h-4" strokeWidth={1.5} />}
          </button>
        </div>
      </div>

      {/* Main Scrollable Canvas Area */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 pb-52 sm:pb-44">
        <div className="max-w-4xl mx-auto space-y-8">
          {/* Error alert */}
          {error && (
            <div
              className="p-3.5 rounded-xl border text-xs leading-relaxed"
              style={{
                borderColor: 'color-mix(in srgb, var(--danger) 35%, var(--border-color))',
                background: 'var(--danger-subtle)',
                color: 'var(--danger)',
              }}
            >
              {error}
            </div>
          )}

          {/* Actively Generating Card */}
          {generating && (
            <div className="space-y-3">
              {/* User Prompt Bubble on right */}
              <div className="flex justify-end">
                <div
                  className="rounded-2xl px-4 py-2.5 max-w-md text-xs sm:text-sm font-medium border text-right space-y-1"
                  style={{
                    borderColor: 'var(--border-color)',
                    background: 'var(--bg-surface)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <p>{generatingPrompt}</p>
                  <div className="flex items-center justify-end gap-2 text-[10px] font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                    <span>{aspectRatio}</span>
                    <span>·</span>
                    <span>{duration}</span>
                    <span>·</span>
                    <span>{activeModelDisplayName}</span>
                  </div>
                </div>
              </div>

              {/* Generating Status */}
              <div
                className="rounded-2xl border p-8 flex flex-col items-center justify-center text-center space-y-3"
                style={{
                  borderColor: 'var(--border-color)',
                  background: 'var(--bg-surface)',
                  minHeight: '360px',
                }}
              >
                <div
                  className="w-10 h-10 rounded-xl border flex items-center justify-center"
                  style={{
                    borderColor: 'var(--border-color)',
                    background: 'var(--bg-main)',
                    color: 'var(--accent)',
                  }}
                >
                  <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.5} />
                </div>
                <div>
                  <h3 className="font-display font-medium text-sm sm:text-base">
                    Generating video with {activeModelDisplayName}
                  </h3>
                  <p className="text-xs mt-1 font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                    Synthesizing motion dynamics · {elapsedSeconds}s elapsed
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Feed of Generated Videos */}
          {filteredVideos.length === 0 && !generating ? (
            /* Empty State: Starter Prompt Showcase */
            <div className="text-center py-12 sm:py-16 space-y-6">
              <div
                className="w-11 h-11 rounded-xl mx-auto flex items-center justify-center border"
                style={{
                  borderColor: 'var(--border-color)',
                  background: 'var(--bg-surface)',
                  color: 'var(--text-muted)',
                }}
              >
                <Film className="w-5 h-5" strokeWidth={1.5} />
              </div>
              <div className="max-w-md mx-auto">
                <h2 className="font-display font-medium text-base sm:text-lg tracking-[-0.015em]">
                  Generate AI videos
                </h2>
                <p className="text-xs sm:text-sm mt-1" style={{ color: 'var(--text-muted)' }}>
                  Enter a prompt, choose camera style, aspect ratio, and model to generate video clips.
                </p>
              </div>

              {/* Starter chips */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl mx-auto pt-2 text-left">
                {STARTER_VIDEOS.map((starter) => (
                  <button
                    key={starter.title}
                    type="button"
                    onClick={() => {
                      setPrompt(starter.prompt);
                      setAspectRatio(starter.aspect);
                      if (inputRef.current) inputRef.current.focus();
                    }}
                    className="p-3.5 rounded-xl border transition-colors text-xs hover:border-[var(--accent)] space-y-1 group"
                    style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-medium group-hover:text-[var(--accent)] transition-colors">
                        {starter.title}
                      </span>
                      <span className="text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded bg-[var(--bg-main)] text-[var(--text-muted)]">
                        {starter.aspect}
                      </span>
                    </div>
                    <p className="line-clamp-2" style={{ color: 'var(--text-muted)' }}>
                      {starter.prompt}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            /* Videos List or Grid */
            <div className={isGrid ? 'grid grid-cols-1 sm:grid-cols-2 gap-5' : 'space-y-8'}>
              {filteredVideos.map((item) => (
                <div key={item.id} className="space-y-3">
                  {/* User prompt pill (stream mode) */}
                  {!isGrid && (
                    <div className="flex justify-end">
                      <div
                        className="rounded-2xl px-4 py-2 max-w-md text-xs sm:text-sm font-medium border text-right space-y-0.5"
                        style={{
                          borderColor: 'var(--border-color)',
                          background: 'var(--bg-surface)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        <p>{item.prompt}</p>
                        <div className="flex items-center justify-end gap-2 text-[10px] font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                          <span>{item.aspectRatio}</span>
                          <span>·</span>
                          <span>{item.duration}</span>
                          <span>·</span>
                          <span>{item.modelName}</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Generated Video Player Card */}
                  <div
                    className="group relative rounded-2xl border overflow-hidden transition-colors"
                    style={{
                      borderColor: 'var(--border-color)',
                      background: 'black',
                    }}
                  >
                    {item.status === 'succeeded' || (!item.status && item.url) ? (
                    <video
                      src={item.url}
                      controls
                      autoPlay
                      loop
                      muted
                      playsInline
                      className="w-full h-auto max-h-[580px] object-contain rounded-2xl"
                    />
                    ) : item.status === 'failed' ? (
                    <div className="w-full h-64 flex flex-col items-center justify-center gap-2 text-white/80">
                      <X className="w-7 h-7 text-red-400" strokeWidth={1.5} />
                      <p className="text-xs font-mono">The render failed on the backend.</p>
                    </div>
                    ) : (
                    <div className="w-full h-64 flex flex-col items-center justify-center gap-3 text-white/80">
                      <Loader2 className="w-6 h-6 animate-spin" strokeWidth={1.5} style={{ color: 'var(--accent)' }} />
                      <p className="text-xs font-mono">
                        Rendering on {item.modelName} · {item.status || 'processing'}
                      </p>
                      <p className="text-[10px] font-mono text-white/40">Job {item.jobId}</p>
                    </div>
                    )}

                    {/* Floating Action Badges */}
                    <div className="absolute top-3 inset-x-3 flex items-center justify-between pointer-events-none">
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-black/75 text-white pointer-events-auto">
                        {item.aspectRatio} · {item.duration} · {item.modelName}
                      </span>
                      <div className="flex items-center gap-1.5 pointer-events-auto">
                        <button
                          type="button"
                          onClick={() => copyUrl(item)}
                          className="p-1.5 rounded-lg bg-black/70 text-white hover:bg-black/90 transition-colors"
                          title="Copy link"
                        >
                          {copiedId === item.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" strokeWidth={1.5} />
                          ) : (
                            <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadVideo(item)}
                          className="p-1.5 rounded-lg bg-black/70 text-white hover:bg-black/90 transition-colors"
                          title="Download video MP4"
                        >
                          <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setLightboxVideo(item)}
                          className="p-1.5 rounded-lg bg-black/70 text-white hover:bg-black/90 transition-colors"
                          title="View fullscreen"
                        >
                          <Maximize2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Floating Bottom Composer Dock */}
      <div className="absolute bottom-3 sm:bottom-5 inset-x-0 px-3 sm:px-4 pointer-events-none flex justify-center z-30">
        <div
          className="pointer-events-auto w-full max-w-2xl rounded-2xl border p-3 sm:p-3.5 space-y-2.5 backdrop-blur-md transition-colors"
          style={{
            borderColor: 'var(--border-color)',
            background: 'var(--bg-glass)',
          }}
        >
          {/* Prompt Text Input */}
          <textarea
            ref={inputRef}
            rows={2}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleGenerate();
              }
            }}
            placeholder="Describe the video you want"
            className="w-full bg-transparent resize-none focus:outline-none text-xs sm:text-sm leading-relaxed placeholder:text-[var(--text-muted)]"
            style={{ color: 'var(--text-primary)' }}
          />

          {/* Bottom Toolbar inside the dock */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
            {/* Left Controls: Aspect Ratio, Model, Duration, Style */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {/* Aspect Ratio Pill */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setAspectPickerOpen((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border text-[11px] font-mono font-medium transition-colors hover:border-[var(--accent)]"
                  style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}
                >
                  <span>{aspectRatio}</span>
                  <ChevronDown className="w-3 h-3 text-[var(--text-muted)]" strokeWidth={1.5} />
                </button>

                {aspectPickerOpen && (
                  <div
                    className="absolute bottom-full left-0 mb-2 w-48 rounded-xl border p-1.5 space-y-1 z-50 text-xs"
                    style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
                  >
                    {VIDEO_ASPECTS.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => {
                          setAspectRatio(r.id);
                          setAspectPickerOpen(false);
                        }}
                        className="w-full flex items-center justify-between px-2 py-1.5 rounded-lg text-left transition-colors hover:bg-[var(--bg-main)]"
                        style={
                          aspectRatio === r.id
                            ? { background: 'var(--accent-subtle)', color: 'var(--accent)', fontWeight: 500 }
                            : undefined
                        }
                      >
                        <span className="font-mono">{r.label}</span>
                        <span className="text-[10px] text-[var(--text-muted)]">{r.sub.split(' ')[0]}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Model Pill */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setModelPickerOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[11px] font-medium transition-colors hover:border-[var(--accent)] max-w-[160px] sm:max-w-[200px]"
                  style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}
                >
                  <Clapperboard className="w-3 h-3 shrink-0" strokeWidth={1.5} style={{ color: 'var(--accent)' }} />
                  <span className="truncate">{activeModelDisplayName}</span>
                  <ChevronDown className="w-3 h-3 text-[var(--text-muted)] shrink-0" strokeWidth={1.5} />
                </button>

                {modelPickerOpen && (
                  <div
                    className="absolute bottom-full left-0 mb-2 w-64 rounded-xl border p-1.5 space-y-1 z-50 text-xs max-h-64 overflow-y-auto"
                    style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
                  >
                    {videoModels.length === 0 ? (
                      <div className="p-2 text-[var(--text-muted)] text-[11px]">No video models available</div>
                    ) : (
                      videoModels.map((m) => (
                        <button
                          key={m.slug}
                          type="button"
                          onClick={() => {
                            onSelectModel(m.slug);
                            setModelPickerOpen(false);
                          }}
                          className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left transition-colors hover:bg-[var(--bg-main)]"
                          style={
                            selectedModel === m.slug
                              ? { background: 'var(--accent-subtle)', color: 'var(--accent)', fontWeight: 500 }
                              : undefined
                          }
                        >
                          <span className="truncate text-xs">{m.displayName}</span>
                          {m.isFree && (
                            <span
                              className="text-[10px] font-mono px-1.5 rounded shrink-0"
                              style={{ background: 'var(--success-subtle)', color: 'var(--success)' }}
                            >
                              Free
                            </span>
                          )}
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* Duration Pill */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setDurationPickerOpen((v) => !v)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-xl border text-[11px] font-mono transition-colors hover:border-[var(--accent)]"
                  style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}
                >
                  <span>{duration}</span>
                  <ChevronDown className="w-3 h-3 text-[var(--text-muted)]" strokeWidth={1.5} />
                </button>

                {durationPickerOpen && (
                  <div
                    className="absolute bottom-full left-0 mb-2 w-28 rounded-xl border p-1 space-y-0.5 z-50 text-xs"
                    style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
                  >
                    {['3s', '5s', '10s'].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => {
                          setDuration(d);
                          setDurationPickerOpen(false);
                        }}
                        className="w-full text-left px-2 py-1 rounded-lg text-xs font-mono transition-colors hover:bg-[var(--bg-main)]"
                        style={
                          duration === d
                            ? { background: 'var(--accent-subtle)', color: 'var(--accent)', fontWeight: 500 }
                            : undefined
                        }
                      >
                        {d}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Style Pill */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setStylePickerOpen((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border text-[11px] font-medium transition-colors hover:border-[var(--accent)]"
                  style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}
                >
                  <span className="text-[var(--text-muted)] text-[10px]">Style</span>
                  <span>{selectedStyle}</span>
                  <ChevronDown className="w-3 h-3 text-[var(--text-muted)]" strokeWidth={1.5} />
                </button>

                {stylePickerOpen && (
                  <div
                    className="absolute bottom-full left-0 mb-2 w-44 rounded-xl border p-1.5 space-y-1 z-50 text-xs"
                    style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
                  >
                    {VIDEO_STYLES.map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => {
                          setSelectedStyle(st);
                          setStylePickerOpen(false);
                        }}
                        className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs transition-colors hover:bg-[var(--bg-main)]"
                        style={
                          selectedStyle === st
                            ? { background: 'var(--accent-subtle)', color: 'var(--accent)', fontWeight: 500 }
                            : undefined
                        }
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Right Controls: Shortcut Hint + Circular Arrow Up Button */}
            <div className="flex items-center gap-2.5">
              <span className="hidden sm:inline text-[10px] text-[var(--text-muted)]">
                Enter to generate · Shift + Enter for new line
              </span>

              <button
                type="button"
                onClick={() => handleGenerate()}
                disabled={!prompt.trim() || generating}
                className="w-8 h-8 rounded-full flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                aria-label="Generate video"
              >
                {generating ? (
                  <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.5} />
                ) : (
                  <ArrowUp className="w-4 h-4" strokeWidth={1.5} />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Lightbox / Fullscreen Video Modal */}
      {lightboxVideo && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/90 backdrop-blur-md"
          onClick={() => setLightboxVideo(null)}
        >
          <div
            className="relative max-w-5xl max-h-[90vh] flex flex-col items-center gap-3 w-full"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Close Button */}
            <button
              type="button"
              onClick={() => setLightboxVideo(null)}
              className="absolute -top-10 right-0 p-1.5 rounded-full bg-black/60 text-white hover:bg-black/90 transition-colors"
            >
              <X className="w-5 h-5" strokeWidth={1.5} />
            </button>

            <video
              src={lightboxVideo.url}
              controls
              autoPlay
              loop
              className="max-w-full max-h-[80vh] rounded-2xl object-contain border"
              style={{ borderColor: 'var(--border-color)' }}
            />

            <div
              className="w-full flex items-center justify-between px-4 py-2.5 rounded-xl border text-xs"
              style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
            >
              <p className="line-clamp-1 flex-1 pr-4" style={{ color: 'var(--text-primary)' }}>
                {lightboxVideo.prompt}
              </p>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => copyUrl(lightboxVideo)}
                  className="px-2.5 py-1 rounded-lg border font-medium flex items-center gap-1 transition-colors hover:border-[var(--accent)]"
                  style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}
                >
                  <Copy className="w-3 h-3" strokeWidth={1.5} />
                  <span>Copy</span>
                </button>
                <button
                  type="button"
                  onClick={() => downloadVideo(lightboxVideo)}
                  className="btn btn-accent btn-sm"
                >
                  <Download className="w-3 h-3" strokeWidth={1.5} />
                  <span>Download MP4</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
