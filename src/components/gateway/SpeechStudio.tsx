'use client';

import { useState, useRef, useEffect } from 'react';
import {
  Volume2,
  Play,
  Pause,
  Download,
  RotateCcw,
  ArrowLeftRight,
  Check,
  Loader2,
  Trash2,
} from 'lucide-react';
import { getSession } from '@/lib/supabase/client';
import type { PlaygroundModel } from './PlaygroundClient';

export interface SpeechVoice {
  id: string;
  name: string;
  gender: 'female' | 'male';
  lang: string;
  desc: string;
}

const VOICES: SpeechVoice[] = [
  {
    id: 'sweet-female-vi',
    name: 'Sweet Female (Vietnamese)',
    gender: 'female',
    lang: 'vi',
    desc: 'Gentle, expressive tone with melodic native pronunciation',
  },
  {
    id: 'alloy',
    name: 'Alloy (Studio Neutral)',
    gender: 'female',
    lang: 'en-US',
    desc: 'Balanced, clear, versatile studio quality for reading and dialogue',
  },
  {
    id: 'nova',
    name: 'Nova (Energetic Female)',
    gender: 'female',
    lang: 'en-US',
    desc: 'Dynamic, warm, engaging voice ideal for narration and guides',
  },
  {
    id: 'echo',
    name: 'Echo (Warm Male)',
    gender: 'male',
    lang: 'en-US',
    desc: 'Smooth, resonant, thoughtful voice for storytelling and audiobooks',
  },
  {
    id: 'shimmer',
    name: 'Shimmer (Soft Female)',
    gender: 'female',
    lang: 'en-US',
    desc: 'Clear, gentle, soothing tone perfect for tutorials and meditation',
  },
  {
    id: 'onyx',
    name: 'Onyx (Deep Male)',
    gender: 'male',
    lang: 'en-US',
    desc: 'Authoritative, deep, steady broadcaster tone with gravitas',
  },
  {
    id: 'fable',
    name: 'Fable (British Expressive)',
    gender: 'male',
    lang: 'en-GB',
    desc: 'Sophisticated British accent with theatrical dramatic pacing',
  },
  {
    id: 'camila',
    name: 'Camila (Spanish Warm)',
    gender: 'female',
    lang: 'es-ES',
    desc: 'Natural, fluent Iberian and Latin American Spanish voice',
  },
  {
    id: 'amelie',
    name: 'Amélie (French Melodic)',
    gender: 'female',
    lang: 'fr-FR',
    desc: 'Elegant, musical French cadence with pristine articulation',
  },
  {
    id: 'sakura',
    name: 'Sakura (Japanese Natural)',
    gender: 'female',
    lang: 'ja-JP',
    desc: 'Polite, clear, modern Tokyo dialect with natural inflection',
  },
];

interface SpeechHistoryItem {
  id: string;
  text: string;
  voiceName: string;
  voiceLang: string;
  audioUrl: string;
  createdAt: number;
}

export function SpeechStudio({
  models,
  selectedModel,
  onSelectModel,
}: {
  models: PlaygroundModel[];
  selectedModel: string;
  onSelectModel: (slug: string) => void;
}) {
  const [text, setText] = useState('');
  const [selectedVoice, setSelectedVoice] = useState<SpeechVoice>(VOICES[0]);
  const [voicePickerOpen, setVoicePickerOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'settings' | 'history'>('settings');

  // Sliders
  const [speed, setSpeed] = useState<number>(1.0);

  // Audio Playback
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentAudioUrl, setCurrentAudioUrl] = useState<string | null>(null);
  const [activeClip, setActiveClip] = useState<{
    voiceId: string;
    voiceName: string;
    voiceLang: string;
  } | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [history, setHistory] = useState<SpeechHistoryItem[]>([]);

  const audioRef = useRef<HTMLAudioElement | null>(null);

  const speechModels = models.filter(
    (m) =>
      (m.kind || '').toLowerCase() === 'speech' ||
      (Array.isArray(m.capabilities) && m.capabilities.includes('speech'))
  );
  const activeSpeechSlug =
    speechModels.find((m) => m.slug === selectedModel)?.slug || speechModels[0]?.slug || '';

  // Load history from localStorage
  useEffect(() => {
    try {
      const saved = localStorage.getItem('aether.speech.history');
      if (saved) {
        setHistory(JSON.parse(saved));
      }
    } catch {}
  }, []);

  const updateHistory = (updater: (prev: SpeechHistoryItem[]) => SpeechHistoryItem[]) => {
    setHistory((prev) => {
      const next = updater(prev);
      try {
        localStorage.setItem('aether.speech.history', JSON.stringify(next.slice(0, 30)));
      } catch {}
      return next;
    });
  };

  const handleResetModifiers = () => {
    setSpeed(1.0);
  };

  const formatTime = (seconds: number) => {
    if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  const handleGenerate = async () => {
    if (!text.trim() || generating) return;
    if (!activeSpeechSlug) {
      setError('No text-to-speech model is currently available.');
      return;
    }

    setGenerating(true);
    setError(null);

    const session = await getSession();
    const token = session?.access_token;

    try {
      const res = await fetch('/api/playground/media', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          kind: 'speech',
          model: activeSpeechSlug,
          prompt: text.trim(),
          voice: selectedVoice.id,
          speed,
        }),
      });

      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(payload.error || `Synthesis failed (${res.status})`);
      }

      let audioSrc = '';
      if (payload.data?.audio) {
        audioSrc = `data:audio/${payload.data.format || 'mp3'};base64,${payload.data.audio}`;
      } else {
        throw new Error('Backend returned no audio data');
      }

      setCurrentAudioUrl(audioSrc);
      setActiveClip({
        voiceId: selectedVoice.id,
        voiceName: selectedVoice.name,
        voiceLang: selectedVoice.lang,
      });

      const newItem: SpeechHistoryItem = {
        id: `speech-${Date.now()}`,
        text: text.trim(),
        voiceName: selectedVoice.name,
        voiceLang: selectedVoice.lang,
        audioUrl: audioSrc,
        createdAt: Date.now(),
      };
      updateHistory((prev) => [newItem, ...prev]);

      // Play audio — onPlay/onPause/onEnded drive isPlaying accurately
      if (audioRef.current) {
        audioRef.current.src = audioSrc;
        audioRef.current.playbackRate = speed;
        audioRef.current.play().catch(() => {
          setIsPlaying(false);
        });
      }
    } catch (err: unknown) {
      // The model's answer is what the studio plays. A local browser voice
      // would look like the model worked when it did not, so the failure is
      // shown instead of papered over.
      setError(err instanceof Error ? err.message : 'Failed to synthesize speech.');
    } finally {
      setGenerating(false);
    }
  };

  const togglePlayPause = () => {
    if (!audioRef.current || !currentAudioUrl) return;
    if (isPlaying) {
      audioRef.current.pause();
    } else {
      audioRef.current.play().catch(() => {
        setIsPlaying(false);
      });
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    setCurrentTime(val);
    if (audioRef.current) {
      audioRef.current.currentTime = val;
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-y-auto">
      {/* Hidden audio element for playback */}
      <audio
        ref={audioRef}
        onTimeUpdate={() => {
          if (audioRef.current) setCurrentTime(audioRef.current.currentTime);
        }}
        onLoadedMetadata={() => {
          if (audioRef.current) setDuration(audioRef.current.duration);
        }}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => setIsPlaying(false)}
      />

      <div className="max-w-6xl w-full mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        {/* Main Grid: Left Editor & Player, Right Controls */}
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-6 items-start">
          {/* Left Column: Text to Speech Editor */}
          <div className="space-y-4">
            <div
              className="rounded-2xl border p-4 sm:p-5 transition-colors flex flex-col justify-between"
              style={{
                borderColor: 'var(--border-color)',
                background: 'var(--bg-surface)',
                minHeight: '380px',
              }}
            >
              {/* Textarea */}
              <textarea
                value={text}
                onChange={(e) => {
                  if (e.target.value.length <= 4000) setText(e.target.value);
                }}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault();
                    handleGenerate();
                  }
                }}
                placeholder="Enter text to read aloud"
                className="w-full bg-transparent resize-none focus:outline-none text-sm leading-relaxed flex-1 placeholder:text-[var(--text-muted)]"
                style={{ color: 'var(--text-primary)', minHeight: '260px' }}
              />

              {/* Bottom controls inside the editor card */}
              <div
                className="flex items-center justify-between pt-4 border-t gap-3"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <div className="flex items-center gap-3">
                  <span className="text-xs font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                    {text.length}/4,000
                  </span>
                  <span className="hidden sm:inline text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    Ctrl/⌘ + Enter to generate
                  </span>
                </div>

                <button
                  type="button"
                  onClick={handleGenerate}
                  disabled={!text.trim() || generating}
                  className="btn btn-accent btn-sm"
                >
                  {generating ? (
                    <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.5} />
                  ) : (
                    <Volume2 className="w-4 h-4" strokeWidth={1.5} />
                  )}
                  <span>{generating ? 'Synthesizing' : 'Generate speech'}</span>
                </button>
              </div>
            </div>

            {/* Error Message */}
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

            {/* Generated Audio Player Card */}
            {currentAudioUrl && (
              <div
                className="rounded-2xl border p-4 sm:p-5 space-y-3"
                style={{
                  borderColor: 'var(--border-color)',
                  background: 'var(--bg-surface)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ background: 'var(--success)' }}
                    />
                    <span className="font-medium text-xs truncate">
                      {activeClip?.voiceName || selectedVoice.name}
                    </span>
                    <span
                      className="text-[11px] font-mono px-1.5 py-0.5 rounded"
                      style={{ background: 'var(--bg-main)', color: 'var(--text-muted)' }}
                    >
                      {activeClip?.voiceLang || selectedVoice.lang}
                    </span>
                  </div>

                  <a
                    href={currentAudioUrl}
                    download={`speech-${activeClip?.voiceId || selectedVoice.id}.mp3`}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border text-xs font-medium transition-colors hover:border-[var(--accent)]"
                    style={{
                      borderColor: 'var(--border-color)',
                      color: 'var(--text-primary)',
                      background: 'var(--bg-main)',
                    }}
                  >
                    <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
                    <span>Download MP3</span>
                  </a>
                </div>

                {/* Scrubber bar and Play button */}
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={togglePlayPause}
                    className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors"
                    style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                    aria-label={isPlaying ? 'Pause' : 'Play'}
                  >
                    {isPlaying ? (
                      <Pause className="w-4 h-4" strokeWidth={1.5} />
                    ) : (
                      <Play className="w-4 h-4 ml-0.5" strokeWidth={1.5} />
                    )}
                  </button>

                  <div className="flex-1 space-y-1">
                    <input
                      type="range"
                      min={0}
                      max={duration || 100}
                      step={0.1}
                      value={currentTime}
                      onChange={handleSeek}
                      className="w-full accent-[var(--accent)] h-1.5 rounded-lg cursor-pointer"
                    />
                    <div className="flex justify-between text-[11px] font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                      <span>{formatTime(currentTime)}</span>
                      <span>{formatTime(duration)}</span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Right Column: Settings and History */}
          <div
            className="rounded-2xl border p-4 sm:p-5 space-y-5"
            style={{
              borderColor: 'var(--border-color)',
              background: 'var(--bg-surface)',
            }}
          >
            {/* Top Tabs: Settings vs History */}
            <div
              className="grid grid-cols-2 rounded-xl p-1 border text-xs font-medium tabular-nums"
              style={{
                borderColor: 'var(--border-color)',
                background: 'var(--bg-main)',
              }}
            >
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className={`py-1.5 text-center rounded-lg transition-colors ${
                  activeTab === 'settings'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-medium border border-[var(--border-subtle)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                Settings
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('history')}
                className={`py-1.5 text-center rounded-lg transition-colors ${
                  activeTab === 'history'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-medium border border-[var(--border-subtle)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                History ({history.length})
              </button>
            </div>

            {activeTab === 'settings' ? (
              <div className="space-y-5">
                {speechModels.length > 0 && (
                  <div>
                    <label
                      htmlFor="speech-model-select"
                      className="block text-xs font-medium mb-2"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      Speech model
                    </label>
                    <select
                      id="speech-model-select"
                      value={activeSpeechSlug}
                      onChange={(e) => onSelectModel(e.target.value)}
                      className="w-full rounded-xl border px-3 py-2 text-xs font-medium outline-none transition-colors focus:border-[var(--accent)]"
                      style={{
                        borderColor: 'var(--border-color)',
                        background: 'var(--bg-main)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {speechModels.map((m) => (
                        <option key={m.slug} value={m.slug}>
                          {m.displayName} {m.isFree ? '(Free)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Voice Card Selector */}
                <div>
                  <label className="block text-xs font-medium mb-2" style={{ color: 'var(--text-secondary)' }}>
                    Voice
                  </label>

                  <button
                    type="button"
                    onClick={() => setVoicePickerOpen(true)}
                    className="w-full text-left group rounded-xl border p-3 flex items-center justify-between gap-3 cursor-pointer transition-colors hover:border-[var(--accent)]"
                    style={{
                      borderColor: 'var(--border-color)',
                      background: 'var(--bg-main)',
                    }}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="w-9 h-9 rounded-lg border shrink-0 flex items-center justify-center"
                        style={{
                          borderColor: 'var(--border-color)',
                          background: 'var(--bg-surface)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        <Volume2 className="w-4 h-4" strokeWidth={1.5} />
                      </div>
                      <div className="min-w-0">
                        <p className="font-medium text-xs sm:text-sm truncate" style={{ color: 'var(--text-primary)' }}>
                          {selectedVoice.name}
                        </p>
                        <p className="font-mono text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                          {selectedVoice.lang}
                        </p>
                      </div>
                    </div>

                    <div
                      className="p-1.5 rounded-lg border text-[var(--text-muted)] group-hover:text-[var(--text-primary)] transition-colors shrink-0"
                      style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-surface)' }}
                      title="Switch voice"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5" strokeWidth={1.5} />
                    </div>
                  </button>
                </div>

                {/* Voice Modifiers */}
                <div className="space-y-4 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                      Voice modifier
                    </span>
                    <button
                      type="button"
                      onClick={handleResetModifiers}
                      className="inline-flex items-center gap-1 text-[11px] hover:underline"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <RotateCcw className="w-3 h-3" strokeWidth={1.5} />
                      <span>Reset</span>
                    </button>
                  </div>

                  {/* Speed */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                      <span style={{ color: 'var(--text-muted)' }}>Speed</span>
                      <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
                        {speed.toFixed(2)}x
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={2.0}
                      step={0.05}
                      value={speed}
                      onChange={(e) => setSpeed(parseFloat(e.target.value))}
                      className="w-full accent-[var(--accent)] h-1.5 rounded-lg cursor-pointer"
                    />
                  </div>
                </div>
              </div>
            ) : (
              /* History Tab */
              <div className="space-y-2.5 max-h-[360px] overflow-y-auto pr-1">
                {history.length === 0 ? (
                  <p className="text-xs text-center py-8" style={{ color: 'var(--text-muted)' }}>
                    No speech generated yet.
                  </p>
                ) : (
                  history.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-xl border p-2.5 space-y-1.5 transition-colors hover:border-[var(--accent)]"
                      style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-main)' }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs line-clamp-2 leading-relaxed" style={{ color: 'var(--text-primary)' }}>
                          {item.text}
                        </p>
                        <button
                          type="button"
                          onClick={() => updateHistory((prev) => prev.filter((h) => h.id !== item.id))}
                          className="p-1 rounded text-[var(--text-muted)] hover:text-rose-400 shrink-0 transition-colors"
                          title="Delete clip"
                        >
                          <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                        </button>
                      </div>

                      <div className="flex items-center justify-between text-[11px] font-mono" style={{ color: 'var(--text-muted)' }}>
                        <span>{item.voiceName}</span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setCurrentAudioUrl(item.audioUrl);
                              setActiveClip({
                                voiceId: item.id,
                                voiceName: item.voiceName,
                                voiceLang: item.voiceLang,
                              });
                              if (audioRef.current) {
                                audioRef.current.src = item.audioUrl;
                                audioRef.current.play().catch(() => {
                                  setIsPlaying(false);
                                });
                              }
                            }}
                            className="inline-flex items-center gap-1 font-medium hover:underline"
                            style={{ color: 'var(--accent)' }}
                          >
                            <Play className="w-3 h-3" strokeWidth={1.5} />
                            <span>Play</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Voice Selection Modal */}
      {voicePickerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div
            className="w-full max-w-lg rounded-2xl border p-5 space-y-4 max-h-[85vh] flex flex-col"
            style={{
              borderColor: 'var(--border-color)',
              background: 'var(--bg-surface)',
            }}
          >
            <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: 'var(--border-subtle)' }}>
              <div>
                <h3 className="font-display font-medium text-sm sm:text-base">Select speech voice</h3>
                <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  Multi-lingual expressive text-to-speech voices
                </p>
              </div>
              <button
                type="button"
                onClick={() => setVoicePickerOpen(false)}
                className="text-xs px-2.5 py-1 rounded-lg border transition-colors hover:border-[var(--accent)]"
                style={{ borderColor: 'var(--border-color)', color: 'var(--text-muted)' }}
              >
                Close
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {VOICES.map((v) => {
                const selected = selectedVoice.id === v.id;
                return (
                  <div
                    key={v.id}
                    onClick={() => {
                      setSelectedVoice(v);
                      setVoicePickerOpen(false);
                    }}
                    className="rounded-xl border p-3 flex items-center justify-between gap-3 cursor-pointer transition-colors hover:border-[var(--accent)]"
                    style={
                      selected
                        ? { borderColor: 'var(--accent)', background: 'var(--accent-subtle)' }
                        : { borderColor: 'var(--border-color)', background: 'var(--bg-main)' }
                    }
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="w-9 h-9 rounded-lg border shrink-0 flex items-center justify-center"
                        style={{
                          borderColor: selected ? 'var(--accent)' : 'var(--border-color)',
                          background: 'var(--bg-surface)',
                          color: selected ? 'var(--accent)' : 'var(--text-muted)',
                        }}
                      >
                        <Volume2 className="w-4 h-4" strokeWidth={1.5} />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="font-medium text-xs sm:text-sm truncate">{v.name}</p>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--bg-surface)] text-[var(--text-muted)]">
                            {v.lang}
                          </span>
                        </div>
                        <p className="text-[11px] truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                          {v.desc}
                        </p>
                      </div>
                    </div>

                    {selected && <Check className="w-4 h-4 shrink-0" strokeWidth={1.5} style={{ color: 'var(--accent)' }} />}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
