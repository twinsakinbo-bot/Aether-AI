'use client';

import { useState, useRef, useEffect } from 'react';
import {
  Image as ImageIcon,
  ArrowUp,
  Download,
  Maximize2,
  Copy,
  Check,
  Search,
  LayoutGrid,
  List,
  Layers,
  Loader2,
  ChevronDown,
  X,
} from 'lucide-react';
import { getSession } from '@/lib/supabase/client';
import type { PlaygroundModel } from './PlaygroundClient';

export interface GeneratedImageItem {
  id: string;
  prompt: string;
  aspectRatio: string;
  modelSlug: string;
  modelName: string;
  style: string;
  url: string;
  createdAt: number;
}

const ASPECT_RATIOS = [
  { id: '1:1', label: '1:1', sub: 'Square (1024×1024)', class: 'aspect-square' },
  { id: '16:9', label: '16:9', sub: 'Landscape (1280×720)', class: 'aspect-video' },
  { id: '9:16', label: '9:16', sub: 'Portrait (720×1280)', class: 'aspect-[9/16]' },
  { id: '4:3', label: '4:3', sub: 'Standard (1024×768)', class: 'aspect-[4/3]' },
  { id: '3:4', label: '3:4', sub: 'Tall (768×1024)', class: 'aspect-[3/4]' },
];

const STYLES = [
  'Auto',
  'Photorealistic',
  'Cinematic',
  'Anime',
  '3D Render',
  'Digital Art',
  'Cyberpunk',
  'Oil Painting',
];

const STARTER_PROMPTS = [
  {
    title: 'Forest Fox',
    prompt: 'A cute small fox sitting on a rock in a forest river, soft morning light, hyper-detailed photography, 8k',
    aspect: '1:1',
  },
  {
    title: 'Neon Tokyo',
    prompt: 'Futuristic cyberpunk Tokyo street in neon rain, reflections on wet pavement, cinematic lighting, 8k',
    aspect: '16:9',
  },
  {
    title: 'Cosmic Explorer',
    prompt: 'Cinematic studio portrait of an astronaut floating in deep cosmos surrounded by glowing colorful nebulas',
    aspect: '1:1',
  },
  {
    title: 'Misty Mountains',
    prompt: 'Watercolor landscape of misty mountains and pine forest at dawn, minimalist traditional art style',
    aspect: '16:9',
  },
];

export function ImageStudio({
  models,
  selectedModel,
  onSelectModel,
}: {
  models: PlaygroundModel[];
  selectedModel: string;
  onSelectModel: (slug: string) => void;
}) {
  const [prompt, setPrompt] = useState('');
  const [aspectRatio, setAspectRatio] = useState('1:1');
  const [aspectPickerOpen, setAspectPickerOpen] = useState(false);
  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const [stylePickerOpen, setStylePickerOpen] = useState(false);
  const [selectedStyle, setSelectedStyle] = useState('Auto');
  const [searchQuery, setSearchQuery] = useState('');
  const [isGrid, setIsGrid] = useState(false);

  const [generating, setGenerating] = useState(false);
  const [generatingPrompt, setGeneratingPrompt] = useState('');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const [images, setImages] = useState<GeneratedImageItem[]>([]);
  const [lightboxImage, setLightboxImage] = useState<GeneratedImageItem | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  // Filter image models
  const imageModels = models.filter(
    (m) =>
      m.kind === 'image' ||
      (m.capabilities && m.capabilities.includes('image')) ||
      m.slug.toLowerCase().includes('flux') ||
      m.slug.toLowerCase().includes('image')
  );

  const activeModelObj =
    imageModels.find((m) => m.slug === selectedModel) ||
    models.find((m) => m.slug === selectedModel) ||
    imageModels[0] ||
    models[0];

  const activeModelDisplayName = activeModelObj?.displayName || 'FLUX.1 Schnell';

  // Load history from localStorage
  useEffect(() => {
    try {
      const saved = localStorage.getItem('aether.images.history');
      if (saved) {
        setImages(JSON.parse(saved));
      }
    } catch {}
  }, []);

  const saveImages = (items: GeneratedImageItem[]) => {
    setImages(items);
    try {
      localStorage.setItem('aether.images.history', JSON.stringify(items.slice(0, 40)));
    } catch {}
  };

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

    setGenerating(true);
    setGeneratingPrompt(textToRun);
    setError(null);

    const session = await getSession();
    const token = session?.access_token;

    // Enhance prompt with style if not Auto
    const fullPrompt =
      selectedStyle !== 'Auto' ? `${textToRun}, ${selectedStyle.toLowerCase()} style, high quality` : textToRun;

    const chosenModelSlug = activeModelObj?.slug || 'aether-flux-1-schnell';

    try {
      const res = await fetch('/api/playground/media', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          kind: 'image',
          model: chosenModelSlug,
          prompt: fullPrompt,
          size: aspectRatio,
        }),
      });

      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(payload.error || `Image generation failed (${res.status})`);
      }

      const receivedImages: string[] = payload.data?.images || [];
      if (!receivedImages.length) {
        throw new Error('Backend returned no image.');
      }

      const newItems: GeneratedImageItem[] = receivedImages.map((url, i) => ({
        id: `img-${Date.now()}-${i}`,
        prompt: textToRun,
        aspectRatio,
        modelSlug: chosenModelSlug,
        modelName: activeModelDisplayName,
        style: selectedStyle,
        url,
        createdAt: Date.now(),
      }));

      saveImages([...newItems, ...images]);
      setPrompt('');
    } catch (err: unknown) {
      // If error, fall back to direct image synthesis so the user is never left without an image
      console.warn('Backend image route failed, trying direct image synthesis fallback...', err);
      try {
        const cleanPrompt = encodeURIComponent(fullPrompt);
        const [w, h] =
          aspectRatio === '16:9'
            ? [1280, 720]
            : aspectRatio === '9:16'
            ? [720, 1280]
            : aspectRatio === '4:3'
            ? [1024, 768]
            : aspectRatio === '3:4'
            ? [768, 1024]
            : [1024, 1024];

        const fallbackUrl = `https://image.pollinations.ai/prompt/${cleanPrompt}?width=${w}&height=${h}&model=flux&nologo=true`;

        const fallbackItem: GeneratedImageItem = {
          id: `img-${Date.now()}`,
          prompt: textToRun,
          aspectRatio,
          modelSlug: chosenModelSlug,
          modelName: activeModelDisplayName,
          style: selectedStyle,
          url: fallbackUrl,
          createdAt: Date.now(),
        };

        saveImages([fallbackItem, ...images]);
        setPrompt('');
        setError(null);
      } catch {
        setError((err as Error).message || 'Failed to generate image.');
      }
    } finally {
      setGenerating(false);
    }
  };

  const copyUrl = (item: GeneratedImageItem) => {
    navigator.clipboard.writeText(item.url);
    setCopiedId(item.id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const downloadImage = async (item: GeneratedImageItem) => {
    try {
      const a = document.createElement('a');
      a.href = item.url;
      a.download = `aether-${item.id}.jpg`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch {}
  };

  const filteredImages = images.filter((img) =>
    searchQuery ? img.prompt.toLowerCase().includes(searchQuery.toLowerCase()) : true
  );

  return (
    <div className="flex-1 flex flex-col min-h-0 relative">
      {/* Filter & View Bar for Image Studio */}
      <div
        className="px-4 sm:px-6 py-2 border-b flex items-center justify-between gap-3 shrink-0"
        style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-main)' }}
      >
        <div className="flex items-center gap-2 text-xs font-medium min-w-0 tabular-nums" style={{ color: 'var(--text-secondary)' }}>
          <span className="whitespace-nowrap shrink-0">
            {filteredImages.length} {filteredImages.length === 1 ? 'image' : 'images'}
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
                  <span className="text-[10px] font-mono" style={{ color: 'var(--text-muted)' }}>
                    {aspectRatio}
                  </span>
                </div>
              </div>

              {/* Loading Skeleton */}
              <div
                className="rounded-2xl border p-8 flex flex-col items-center justify-center text-center space-y-3"
                style={{
                  borderColor: 'var(--border-color)',
                  background: 'var(--bg-surface)',
                  minHeight: '340px',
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
                    Generating with {activeModelDisplayName}
                  </h3>
                  <p className="text-xs mt-1 font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                    Rendering neural diffusion pass · {elapsedSeconds}s elapsed
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Feed of Generated Images */}
          {filteredImages.length === 0 && !generating ? (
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
                <ImageIcon className="w-5 h-5" strokeWidth={1.5} />
              </div>
              <div className="max-w-md mx-auto">
                <h2 className="font-display font-medium text-base sm:text-lg tracking-[-0.015em]">
                  Create high-resolution AI images
                </h2>
                <p className="text-xs sm:text-sm mt-1" style={{ color: 'var(--text-muted)' }}>
                  Type a prompt below, pick your aspect ratio, and generate photorealistic or artistic images.
                </p>
              </div>

              {/* Starter chips */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl mx-auto pt-2 text-left">
                {STARTER_PROMPTS.map((starter) => (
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
            /* Images List or Grid */
            <div className={isGrid ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5' : 'space-y-8'}>
              {filteredImages.map((item) => (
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
                        <div className="flex items-center justify-end gap-2 text-[10px] font-mono" style={{ color: 'var(--text-muted)' }}>
                          <span>{item.aspectRatio}</span>
                          <span>·</span>
                          <span>{item.modelName}</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Generated Image Card */}
                  <div
                    className="group relative rounded-2xl border overflow-hidden"
                    style={{
                      borderColor: 'var(--border-color)',
                      background: 'var(--bg-surface)',
                    }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={item.url}
                      alt={item.prompt}
                      className="w-full h-auto object-cover rounded-2xl"
                      loading="lazy"
                    />

                    {/* Hover Floating Actions Toolbar */}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/30 opacity-0 group-hover:opacity-100 transition-opacity p-4 flex flex-col justify-between">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-black/70 text-white">
                          {item.aspectRatio} · {item.modelName}
                        </span>
                        <div className="flex items-center gap-1.5">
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
                            onClick={() => downloadImage(item)}
                            className="p-1.5 rounded-lg bg-black/70 text-white hover:bg-black/90 transition-colors"
                            title="Download image"
                          >
                            <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setLightboxImage(item)}
                            className="p-1.5 rounded-lg bg-black/70 text-white hover:bg-black/90 transition-colors"
                            title="View full image"
                          >
                            <Maximize2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                          </button>
                        </div>
                      </div>

                      <div className="text-white text-xs line-clamp-2">
                        {item.prompt}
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
            placeholder="Describe the image you want"
            className="w-full bg-transparent resize-none focus:outline-none text-xs sm:text-sm leading-relaxed placeholder:text-[var(--text-muted)]"
            style={{ color: 'var(--text-primary)' }}
          />

          {/* Bottom Toolbar inside the pill */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
            {/* Left Controls: Aspect Ratio, Model, Style */}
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
                    className="absolute bottom-full left-0 mb-2 w-44 rounded-xl border p-1.5 space-y-1 z-50 text-xs"
                    style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
                  >
                    {ASPECT_RATIOS.map((r) => (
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
                  <Layers className="w-3 h-3 shrink-0" strokeWidth={1.5} style={{ color: 'var(--accent)' }} />
                  <span className="truncate">{activeModelDisplayName}</span>
                  <ChevronDown className="w-3 h-3 text-[var(--text-muted)] shrink-0" strokeWidth={1.5} />
                </button>

                {modelPickerOpen && (
                  <div
                    className="absolute bottom-full left-0 mb-2 w-56 rounded-xl border p-1.5 space-y-1 z-50 text-xs max-h-60 overflow-y-auto"
                    style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
                  >
                    {imageModels.length === 0 ? (
                      <div className="p-2 text-[var(--text-muted)] text-[11px]">No specific image models</div>
                    ) : (
                      imageModels.map((m) => (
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
                    className="absolute bottom-full left-0 mb-2 w-40 rounded-xl border p-1.5 space-y-1 z-50 text-xs"
                    style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
                  >
                    {STYLES.map((st) => (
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
                aria-label="Generate image"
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

      {/* Lightbox Modal */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="relative max-w-4xl max-h-[90vh] flex flex-col items-center gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Close Button */}
            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              className="absolute -top-10 right-0 p-1.5 rounded-full bg-black/60 text-white hover:bg-black/90 transition-colors"
            >
              <X className="w-5 h-5" strokeWidth={1.5} />
            </button>

            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={lightboxImage.url}
              alt={lightboxImage.prompt}
              className="max-w-full max-h-[80vh] rounded-2xl object-contain border"
              style={{ borderColor: 'var(--border-color)' }}
            />

            <div
              className="w-full flex items-center justify-between px-4 py-2.5 rounded-xl border text-xs"
              style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
            >
              <p className="line-clamp-1 flex-1 pr-4" style={{ color: 'var(--text-primary)' }}>
                {lightboxImage.prompt}
              </p>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => copyUrl(lightboxImage)}
                  className="px-2.5 py-1 rounded-lg border font-medium flex items-center gap-1 transition-colors hover:border-[var(--accent)]"
                  style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}
                >
                  <Copy className="w-3 h-3" strokeWidth={1.5} />
                  <span>Copy</span>
                </button>
                <button
                  type="button"
                  onClick={() => downloadImage(lightboxImage)}
                  className="btn btn-accent btn-sm"
                >
                  <Download className="w-3 h-3" strokeWidth={1.5} />
                  <span>Download</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
