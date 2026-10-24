'use client';

import { useState, useRef, useEffect } from 'react';
import {
  Volume2,
  VolumeX,
  Play,
  Pause,
  Download,
  RotateCcw,
  Sparkles,
  ArrowLeftRight,
  Check,
  Loader2,
  Music,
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
  gradient: string;
}

const VOICES: SpeechVoice[] = [
  {
    id: 'sweet-female-vi',
    name: 'Sweet Female (Vietnamese)',
    gender: 'female',
    lang: 'vi',
    desc: 'Gentle, expressive tone with melodic native pronunciation',
    gradient: 'linear-gradient(135deg, #f97316 0%, #ec4899 50%, #8b5cf6 100%)',
  },
  {
    id: 'alloy',
    name: 'Alloy (Studio Neutral)',
    gender: 'female',
    lang: 'en-US',
    desc: 'Balanced, clear, versatile studio quality for reading and dialogue',
    gradient: 'linear-gradient(135deg, #10b981 0%, #06b6d4 100%)',
  },
  {
    id: 'nova',
    name: 'Nova (Energetic Female)',
    gender: 'female',
    lang: 'en-US',
    desc: 'Dynamic, warm, engaging voice ideal for narration and guides',
    gradient: 'linear-gradient(135deg, #f43f5e 0%, #fb923c 100%)',
  },
  {
    id: 'echo',
    name: 'Echo (Warm Male)',
    gender: 'male',
    lang: 'en-US',
    desc: 'Smooth, resonant, thoughtful voice for storytelling and audiobooks',
    gradient: 'linear-gradient(135deg, #3b82f6 0%, #8b5cf6 100%)',
  },
  {
    id: 'shimmer',
    name: 'Shimmer (Soft Female)',
    gender: 'female',
    lang: 'en-US',
    desc: 'Clear, gentle, soothing tone perfect for tutorials and meditation',
    gradient: 'linear-gradient(135deg, #a855f7 0%, #ec4899 100%)',
  },
  {
    id: 'onyx',
    name: 'Onyx (Deep Male)',
    gender: 'male',
    lang: 'en-US',
    desc: 'Authoritative, deep, steady broadcaster tone with gravitas',
    gradient: 'linear-gradient(135deg, #0f172a 0%, #334155 50%, #475569 100%)',
  },
  {
    id: 'fable',
    name: 'Fable (British Expressive)',
    gender: 'male',
    lang: 'en-GB',
    desc: 'Sophisticated British accent with theatrical dramatic pacing',
    gradient: 'linear-gradient(135deg, #eab308 0%, #f97316 100%)',
  },
  {
    id: 'camila',
    name: 'Camila (Spanish Warm)',
    gender: 'female',
    lang: 'es-ES',
    desc: 'Natural, fluent Iberian and Latin American Spanish voice',
    gradient: 'linear-gradient(135deg, #10b981 0%, #eab308 100%)',
  },
  {
    id: 'amelie',
    name: 'Amélie (French Melodic)',
    gender: 'female',
    lang: 'fr-FR',
    desc: 'Elegant, musical French cadence with pristine articulation',
    gradient: 'linear-gradient(135deg, #6366f1 0%, #ec4899 100%)',
  },
  {
    id: 'sakura',
    name: 'Sakura (Japanese Natural)',
    gender: 'female',
    lang: 'ja-JP',
    desc: 'Polite, clear, modern Tokyo dialect with natural inflection',
    gradient: 'linear-gradient(135deg, #ec4899 0%, #f43f5e 100%)',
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
  const [pitch, setPitch] = useState<number>(0);
  const [volume, setVolume] = useState<number>(0);

  // Audio Playback
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentAudioUrl, setCurrentAudioUrl] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [history, setHistory] = useState<SpeechHistoryItem[]>([]);

  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Load history from localStorage
  useEffect(() => {
    try {
      const saved = localStorage.getItem('aether.speech.history');
      if (saved) {
        setHistory(JSON.parse(saved));
      }
    } catch {}
  }, []);

  const saveHistory = (items: SpeechHistoryItem[]) => {
    setHistory(items);
    try {
      localStorage.setItem('aether.speech.history', JSON.stringify(items.slice(0, 30)));
    } catch {}
  };

  const handleResetModifiers = () => {
    setSpeed(1.0);
    setPitch(0);
    setVolume(0);
  };

  const formatTime = (seconds: number) => {
    if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  const handleGenerate = async () => {
    if (!text.trim() || generating) return;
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
          model: selectedModel || 'aether-mai-voice-2-1',
          prompt: text.trim(),
          voice: selectedVoice.lang,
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
      setIsPlaying(true);

      const newItem: SpeechHistoryItem = {
        id: `speech-${Date.now()}`,
        text: text.trim(),
        voiceName: selectedVoice.name,
        voiceLang: selectedVoice.lang,
        audioUrl: audioSrc,
        createdAt: Date.now(),
      };
      saveHistory([newItem, ...history]);

      // Play audio
      if (audioRef.current) {
        audioRef.current.src = audioSrc;
        audioRef.current.playbackRate = speed;
        audioRef.current.play().catch(() => {});
      }
    } catch (err: unknown) {
      console.warn('Backend TTS failed, trying client speech synthesis fallback...', err);

      // Client-side Web Speech fallback for instant playback
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
          const utterance = new SpeechSynthesisUtterance(text.trim());
          utterance.rate = speed;
          utterance.pitch = Math.max(0.5, Math.min(2.0, 1 + pitch / 10));
          utterance.volume = volume <= 0 ? 1 : Math.min(1, volume / 100);

          const voices = window.speechSynthesis.getVoices();
          const match = voices.find(
            (v) =>
              v.lang.toLowerCase().startsWith(selectedVoice.lang.toLowerCase()) ||
              v.name.toLowerCase().includes(selectedVoice.name.toLowerCase())
          );
          if (match) utterance.voice = match;

          utterance.onstart = () => setIsPlaying(true);
          utterance.onend = () => setIsPlaying(false);
          utterance.onerror = () => setIsPlaying(false);

          window.speechSynthesis.speak(utterance);
          setError(null);
        } catch {
          setError((err as Error).message || 'Failed to synthesize speech.');
        }
      } else {
        setError((err as Error).message || 'Failed to synthesize speech.');
      }
    } finally {
      setGenerating(false);
    }
  };

  const togglePlayPause = () => {
    if (!audioRef.current || !currentAudioUrl) return;
    if (isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
    } else {
      audioRef.current.play().catch(() => {});
      setIsPlaying(true);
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
        onEnded={() => setIsPlaying(false)}
      />

      <div className="max-w-6xl w-full mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        {/* Main Grid: Left Editor & Player, Right Controls */}
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-6 items-start">
          {/* Left Column: Text to Speech Editor */}
          <div className="space-y-4">
            <div
              className="rounded-2xl border p-4 sm:p-5 transition-all flex flex-col justify-between"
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
                placeholder="Enter text to read aloud..."
                className="w-full bg-transparent resize-none focus:outline-none text-sm leading-relaxed flex-1 placeholder:text-[var(--text-muted)]"
                style={{ color: 'var(--text-primary)', minHeight: '260px' }}
              />

              {/* Bottom controls inside the editor card */}
              <div
                className="flex items-center justify-between pt-4 border-t gap-3"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <div className="flex items-center gap-3">
                  <span className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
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
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-medium text-xs sm:text-sm text-white transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-sm hover:brightness-105"
                  style={{
                    background: '#10b981',
                  }}
                >
                  {generating ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                  <span>{generating ? 'Synthesizing…' : '+ Generate speech'}</span>
                </button>
              </div>
            </div>

            {/* Error Message */}
            {error && (
              <div
                className="p-3.5 rounded-xl border text-xs leading-relaxed"
                style={{
                  borderColor: 'rgba(239, 68, 68, 0.3)',
                  background: 'rgba(239, 68, 68, 0.08)',
                  color: '#ef4444',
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
                      className="w-2.5 h-2.5 rounded-full shrink-0 animate-pulse"
                      style={{ background: '#10b981' }}
                    />
                    <span className="font-semibold text-xs truncate">
                      {selectedVoice.name}
                    </span>
                    <span
                      className="text-[10px] font-mono px-1.5 py-0.5 rounded uppercase"
                      style={{ background: 'var(--bg-main)', color: 'var(--text-muted)' }}
                    >
                      {selectedVoice.lang}
                    </span>
                  </div>

                  <a
                    href={currentAudioUrl}
                    download={`speech-${selectedVoice.id}.mp3`}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border text-xs font-medium transition-colors hover:border-[#10b981]/50"
                    style={{
                      borderColor: 'var(--border-color)',
                      color: 'var(--text-primary)',
                      background: 'var(--bg-main)',
                    }}
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download MP3</span>
                  </a>
                </div>

                {/* Scrubber bar and Play button */}
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={togglePlayPause}
                    className="w-10 h-10 rounded-full flex items-center justify-center text-white shrink-0 shadow-md transition-transform hover:scale-105"
                    style={{ background: '#10b981' }}
                    aria-label={isPlaying ? 'Pause' : 'Play'}
                  >
                    {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
                  </button>

                  <div className="flex-1 space-y-1">
                    <input
                      type="range"
                      min={0}
                      max={duration || 100}
                      step={0.1}
                      value={currentTime}
                      onChange={handleSeek}
                      className="w-full accent-[#10b981] h-1.5 rounded-lg cursor-pointer"
                    />
                    <div className="flex justify-between text-[11px] font-mono" style={{ color: 'var(--text-muted)' }}>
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
              className="grid grid-cols-2 rounded-xl p-1 border text-xs font-medium"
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
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold shadow-sm'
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
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold shadow-sm'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                History ({history.length})
              </button>
            </div>

            {activeTab === 'settings' ? (
              <div className="space-y-5">
                {/* Voice Card Selector */}
                <div>
                  <label className="block text-xs font-semibold mb-2" style={{ color: 'var(--text-secondary)' }}>
                    Voice
                  </label>

                  <div
                    onClick={() => setVoicePickerOpen(true)}
                    className="group rounded-2xl border p-3 flex items-center justify-between gap-3 cursor-pointer transition-all hover:border-[#10b981]/50"
                    style={{
                      borderColor: 'var(--border-color)',
                      background: 'var(--bg-main)',
                    }}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="w-10 h-10 rounded-xl shrink-0 shadow-inner flex items-center justify-center"
                        style={{ background: selectedVoice.gradient }}
                      >
                        <Volume2 className="w-5 h-5 text-white/90 drop-shadow-sm" />
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-xs sm:text-sm truncate" style={{ color: 'var(--text-primary)' }}>
                          {selectedVoice.name}
                        </p>
                        <p className="font-mono text-[11px] truncate uppercase" style={{ color: 'var(--text-muted)' }}>
                          {selectedVoice.lang}
                        </p>
                      </div>
                    </div>

                    <div
                      className="p-1.5 rounded-lg border text-[var(--text-muted)] group-hover:text-[var(--text-primary)] transition-colors shrink-0"
                      style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-surface)' }}
                      title="Switch voice"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5" />
                    </div>
                  </div>
                </div>

                {/* Voice Modifiers */}
                <div className="space-y-4 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                      Voice modifier
                    </span>
                    <button
                      type="button"
                      onClick={handleResetModifiers}
                      className="inline-flex items-center gap-1 text-[11px] hover:underline"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset</span>
                    </button>
                  </div>

                  {/* Speed */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-mono">
                      <span style={{ color: 'var(--text-muted)' }}>Speed</span>
                      <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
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
                      className="w-full accent-[#10b981] h-1.5 rounded-lg cursor-pointer"
                    />
                  </div>

                  {/* Pitch */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-mono">
                      <span style={{ color: 'var(--text-muted)' }}>Pitch</span>
                      <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {pitch > 0 ? `+${pitch}` : pitch}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-10}
                      max={10}
                      step={1}
                      value={pitch}
                      onChange={(e) => setPitch(parseInt(e.target.value, 10))}
                      className="w-full accent-[#10b981] h-1.5 rounded-lg cursor-pointer"
                    />
                  </div>

                  {/* Volume */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-mono">
                      <span style={{ color: 'var(--text-muted)' }}>Volume</span>
                      <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {volume}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={volume}
                      onChange={(e) => setVolume(parseInt(e.target.value, 10))}
                      className="w-full accent-[#10b981] h-1.5 rounded-lg cursor-pointer"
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
                      className="rounded-xl border p-2.5 space-y-1.5 transition-colors hover:border-[#10b981]/40"
                      style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-main)' }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs line-clamp-2 leading-relaxed" style={{ color: 'var(--text-primary)' }}>
                          {item.text}
                        </p>
                        <button
                          type="button"
                          onClick={() => saveHistory(history.filter((h) => h.id !== item.id))}
                          className="p-1 rounded text-[var(--text-muted)] hover:text-rose-400 shrink-0"
                          title="Delete clip"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>

                      <div className="flex items-center justify-between text-[10px] font-mono" style={{ color: 'var(--text-muted)' }}>
                        <span>{item.voiceName}</span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setCurrentAudioUrl(item.audioUrl);
                              if (audioRef.current) {
                                audioRef.current.src = item.audioUrl;
                                audioRef.current.play().catch(() => {});
                                setIsPlaying(true);
                              }
                            }}
                            className="inline-flex items-center gap-1 text-[#10b981] font-semibold hover:underline"
                          >
                            <Play className="w-3 h-3 fill-current" />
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
            className="w-full max-w-lg rounded-2xl border p-5 shadow-2xl space-y-4 max-h-[85vh] flex flex-col"
            style={{
              borderColor: 'var(--border-color)',
              background: 'var(--bg-surface)',
            }}
          >
            <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: 'var(--border-subtle)' }}>
              <div>
                <h3 className="font-semibold text-sm sm:text-base">Select Speech Voice</h3>
                <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  Multi-lingual expressive text-to-speech voices
                </p>
              </div>
              <button
                type="button"
                onClick={() => setVoicePickerOpen(false)}
                className="text-xs px-2.5 py-1 rounded-lg border"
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
                    className={`rounded-xl border p-3 flex items-center justify-between gap-3 cursor-pointer transition-all ${
                      selected
                        ? 'border-[#10b981] bg-[#10b981]/10'
                        : 'border-[var(--border-color)] hover:border-[#10b981]/50 bg-[var(--bg-main)]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="w-9 h-9 rounded-lg shrink-0 flex items-center justify-center shadow-inner"
                        style={{ background: v.gradient }}
                      >
                        <Volume2 className="w-4 h-4 text-white" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="font-semibold text-xs sm:text-sm truncate">{v.name}</p>
                          <span className="text-[10px] font-mono uppercase px-1 rounded bg-[var(--bg-surface)] text-[var(--text-muted)]">
                            {v.lang}
                          </span>
                        </div>
                        <p className="text-[11px] truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                          {v.desc}
                        </p>
                      </div>
                    </div>

                    {selected && <Check className="w-4 h-4 text-[#10b981] shrink-0" />}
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
