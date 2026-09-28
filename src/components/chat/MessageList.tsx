'use client';

import React, { useState, useEffect, useRef } from 'react';
import { MarkdownRenderer } from './MarkdownRenderer';
import {
  Copy,
  RefreshCw,
  Check,
  Edit2,
  ThumbsUp,
  ThumbsDown,
  Volume2,
  VolumeX,
  ArrowDown,
  ChevronDown,
  Zap,
} from 'lucide-react';
import { cleanTextForSpeech } from '@/lib/utils/speech-sanitizer';
import { Tooltip } from '../ui/Tooltip';
import { Logo } from '../ui/Logo';

export interface MessageItem {
  id?: string;
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  metadata?: {
    provider?: string;
    model?: string;
    error?: boolean;
  };
}

interface MessageListProps {
  messages: MessageItem[];
  isGenerating: boolean;
  onRegenerate: () => void;
  onRegenerateWithModel?: (modelId: string) => void;
  onEditPrompt?: (newContent: string) => void;
  onOpenCanvas?: (code: string, language: string) => void;
}

export function MessageList({
  messages,
  isGenerating,
  onRegenerate,
  onRegenerateWithModel,
  onEditPrompt,
  onOpenCanvas,
}: MessageListProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editBuffer, setEditBuffer] = useState('');
  const [likedMap, setLikedMap] = useState<Record<string, 'up' | 'down' | null>>({});
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [showScrollButton, setShowScrollButton] = useState(false);
  const [regenMenuOpen, setRegenMenuOpen] = useState(false);
  const [regenModels, setRegenModels] = useState<{ id: string; name: string; provider: string }[]>([]);
  const [regenModelsLoading, setRegenModelsLoading] = useState(false);

  const bottomRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const isPinnedToBottom = useRef(true);

  useEffect(() => {
    if (isPinnedToBottom.current) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isGenerating]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    isPinnedToBottom.current = atBottom;
    setShowScrollButton(!atBottom);
  };

  const scrollToBottom = () => {
    isPinnedToBottom.current = true;
    setShowScrollButton(false);
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleCopy = (content: string, id: string) => {
    navigator.clipboard.writeText(content);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleStartEdit = (index: number, content: string) => {
    setEditingIndex(index);
    setEditBuffer(content);
  };

  const handleSaveEdit = () => {
    if (editingIndex !== null && editBuffer.trim() && onEditPrompt) {
      onEditPrompt(editBuffer);
      setEditingIndex(null);
    }
  };

  const handleToggleLike = (id: string, type: 'up' | 'down') => {
    setLikedMap((prev) => ({
      ...prev,
      [id]: prev[id] === type ? null : type,
    }));
  };

  const toggleRegenMenu = async () => {
    const next = !regenMenuOpen;
    setRegenMenuOpen(next);
    if (next && regenModels.length === 0) {
      setRegenModelsLoading(true);
      try {
        const res = await fetch('/api/ai-gateway/models?type=chat');
        if (res.ok) {
          const json = await res.json();
          const list = Array.isArray(json) ? json : json.data || [];
          setRegenModels(
            list.map((m: { id: string; name?: string; provider?: string }) => ({
              id: m.id,
              name: m.name || m.id.split('/').pop() || m.id,
              provider: m.provider || m.id.split('/')[0] || '',
            }))
          );
        }
      } catch {
        // ignore
      } finally {
        setRegenModelsLoading(false);
      }
    }
  };

  const handleToggleSpeak = (rawContent: string, id: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      alert('Text-to-speech is not supported in your browser.');
      return;
    }

    if (speakingId === id) {
      window.speechSynthesis.cancel();
      setSpeakingId(null);
      return;
    }

    window.speechSynthesis.cancel();

    const spokenText = cleanTextForSpeech(rawContent);
    if (!spokenText.trim()) return;

    const utterance = new SpeechSynthesisUtterance(spokenText);
    utterance.rate = 1.0;
    utterance.pitch = 1.0;

    utterance.onend = () => setSpeakingId(null);
    utterance.onerror = () => setSpeakingId(null);

    setSpeakingId(id);
    window.speechSynthesis.speak(utterance);
  };

  return (
    <div ref={scrollRef} onScroll={handleScroll} className="w-full h-full overflow-y-auto">
      <div className="w-full max-w-3xl mx-auto px-4 py-6 space-y-6">
      {messages.map((msg, idx) => {
        const isUser = msg.role === 'user';
        const msgId = msg.id || `msg-${idx}`;
        const isLastAssistant = !isUser && idx === messages.length - 1;

        if (isUser) {
          const isEditing = editingIndex === idx;

          return (
            <div key={msgId} className="flex justify-end group">
              <div className="max-w-[85%] sm:max-w-[75%]">
                {isEditing ? (
                  <div className="space-y-2 p-3 bg-slate-100 dark:bg-[#2f2f2f] rounded-2xl border border-slate-300 dark:border-white/10 shadow-lg">
                    <textarea
                      value={editBuffer}
                      onChange={(e) => setEditBuffer(e.target.value)}
                      rows={3}
                      className="w-full bg-transparent text-sm text-slate-900 dark:text-slate-100 focus:outline-none resize-none"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        onClick={() => setEditingIndex(null)}
                        className="px-3 py-1 rounded-lg text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={handleSaveEdit}
                        className="px-3 py-1 rounded-lg text-xs bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-semibold"
                      >
                        Save & Submit
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="relative group/user font-sans text-sm bg-slate-100 dark:bg-[#2f2f2f] text-slate-900 dark:text-[#ededed] px-5 py-2.5 rounded-3xl">
                    <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                    <div className="absolute -left-16 top-1.5 flex items-center gap-0.5 opacity-0 group-hover/user:opacity-100 transition-opacity">
                      <Tooltip content={copiedId === msgId ? 'Copied!' : 'Copy message'} side="left">
                        <button
                          onClick={() => handleCopy(msg.content, msgId)}
                          className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-white"
                        >
                          {copiedId === msgId ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </Tooltip>
                      {onEditPrompt && (
                        <Tooltip content="Edit message" side="left">
                          <button
                            onClick={() => handleStartEdit(idx, msg.content)}
                            className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-white"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        </Tooltip>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        }

        // Assistant Message
        const likedState = likedMap[msgId];
        const isSpeaking = speakingId === msgId;

        return (
          <div key={msgId} className="flex items-start gap-4 group">
            <div className="w-7 h-7 rounded-md bg-slate-100 dark:bg-white/[0.06] text-slate-700 dark:text-[#ededed] border border-slate-200 dark:border-white/[0.08] flex items-center justify-center shrink-0 mt-0.5">
              <Logo size="sm" />
            </div>

            <div className="flex-1 space-y-2 min-w-0">
              <div className="text-slate-900 dark:text-[#ececec] leading-relaxed">
                <MarkdownRenderer content={msg.content} onOpenCanvas={onOpenCanvas} />
              </div>

              {/* Action Toolbar */}
              {!isGenerating && msg.content && !msg.metadata?.error && (
                <div className="flex items-center gap-1 text-xs text-slate-400 dark:text-[#8e8e8e] pt-1 opacity-80 group-hover:opacity-100 transition-opacity">
                  <Tooltip content={copiedId === msgId ? 'Copied!' : 'Copy response'} side="bottom">
                    <button
                      onClick={() => handleCopy(msg.content, msgId)}
                      className="p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-white/10 hover:text-slate-700 dark:hover:text-[#ececec] transition-colors"
                    >
                      {copiedId === msgId ? (
                        <Check className="w-3.5 h-3.5 text-slate-700 dark:text-[#ededed]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </Tooltip>

                  <Tooltip content={isSpeaking ? 'Stop reading' : 'Read aloud'} side="bottom">
                    <button
                      onClick={() => handleToggleSpeak(msg.content, msgId)}
                      className={`p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-white/10 transition-colors ${
                        isSpeaking ? 'text-slate-700 dark:text-[#ededed] animate-pulse' : 'hover:text-slate-700 dark:hover:text-[#ececec]'
                      }`}
                    >
                      {isSpeaking ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                    </button>
                  </Tooltip>

                  <Tooltip content="Good response" side="bottom">
                    <button
                      onClick={() => handleToggleLike(msgId, 'up')}
                      className={`p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-white/10 transition-colors ${
                        likedState === 'up' ? 'text-slate-700 dark:text-[#ededed]' : 'hover:text-slate-700 dark:hover:text-[#ececec]'
                      }`}
                    >
                      <ThumbsUp className="w-3.5 h-3.5" />
                    </button>
                  </Tooltip>

                  <Tooltip content="Bad response" side="bottom">
                    <button
                      onClick={() => handleToggleLike(msgId, 'down')}
                      className={`p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-white/10 transition-colors ${
                        likedState === 'down' ? 'text-rose-500' : 'hover:text-slate-700 dark:hover:text-[#ececec]'
                      }`}
                    >
                      <ThumbsDown className="w-3.5 h-3.5" />
                    </button>
                  </Tooltip>

                  {isLastAssistant && (
                    <div className="relative flex items-center">
                      <Tooltip content="Regenerate response" side="bottom">
                        <button
                          onClick={() => onRegenerate()}
                          className="p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-white/10 hover:text-slate-700 dark:hover:text-[#ececec] transition-colors"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                        </button>
                      </Tooltip>
                      {onRegenerateWithModel && (
                        <Tooltip content="Regenerate with another model" side="bottom">
                          <button
                            onClick={toggleRegenMenu}
                            aria-expanded={regenMenuOpen}
                            className="p-1 rounded-md hover:bg-slate-100 dark:hover:bg-white/10 hover:text-slate-700 dark:hover:text-[#ececec] transition-colors"
                          >
                            <ChevronDown className="w-3 h-3" />
                          </button>
                        </Tooltip>
                      )}
                      {regenMenuOpen && (
                        <div className="absolute bottom-full left-0 mb-1 w-56 max-h-64 overflow-y-auto rounded-xl bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/10 shadow-xl z-30 p-1">
                          <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                            Regenerate with
                          </div>
                          {regenModelsLoading && (
                            <div className="px-2.5 py-2 text-xs text-slate-500">Loading models…</div>
                          )}
                          {!regenModelsLoading && regenModels.length === 0 && (
                            <div className="px-2.5 py-2 text-xs text-slate-500">No models available.</div>
                          )}
                          {!regenModelsLoading &&
                            regenModels.map((m) => (
                              <button
                                key={m.id}
                                onClick={() => {
                                  setRegenMenuOpen(false);
                                  onRegenerateWithModel?.(m.id);
                                }}
                                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs hover:bg-slate-50 dark:hover:bg-white/5 transition-colors"
                              >
                                <Zap className="w-3 h-3 text-yellow-500 shrink-0" />
                                <span className="truncate">{m.name}</span>
                                <span className="ml-auto text-[10px] uppercase text-slate-400">
                                  {m.provider}
                                </span>
                              </button>
                            ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {!isGenerating && msg.metadata?.error && (
                <button
                  onClick={() => onRegenerate()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Retry
                </button>
              )}
            </div>
          </div>
        );
      })}

      {/* Streaming Indicator */}
      {isGenerating && (
        <div className="flex items-center gap-4">
          <div className="w-7 h-7 rounded-md bg-slate-100 dark:bg-white/[0.06] text-slate-700 dark:text-[#ededed] border border-slate-200 dark:border-white/[0.08] flex items-center justify-center shrink-0 animate-pulse">
            <Logo size="sm" />
          </div>
          <div className="w-2 h-2 rounded-full bg-slate-400 dark:bg-white animate-ping" />
        </div>
      )}

        <div ref={bottomRef} />
      </div>

      {showScrollButton && (
        <button
          onClick={scrollToBottom}
          className="sticky bottom-4 left-1/2 -translate-x-1/2 flex items-center justify-center w-8 h-8 rounded-full bg-white dark:bg-[#242424] border border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-[#ededed] shadow-md hover:bg-slate-50 dark:hover:bg-[#2a2a2a] transition-colors"
          aria-label="Scroll to bottom"
        >
          <ArrowDown className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}
