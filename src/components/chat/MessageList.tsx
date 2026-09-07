'use client';

import React, { useState, useEffect, useRef } from 'react';
import { MarkdownRenderer } from './MarkdownRenderer';
import {
  Sparkles,
  Copy,
  RefreshCw,
  Check,
  Edit2,
  ThumbsUp,
  ThumbsDown,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { cleanTextForSpeech } from '@/lib/utils/speech-sanitizer';
import { Tooltip } from '../ui/Tooltip';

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
  onEditPrompt?: (newContent: string) => void;
  onOpenCanvas?: (code: string, language: string) => void;
}

export function MessageList({
  messages,
  isGenerating,
  onRegenerate,
  onEditPrompt,
  onOpenCanvas,
}: MessageListProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editBuffer, setEditBuffer] = useState('');
  const [likedMap, setLikedMap] = useState<Record<string, 'up' | 'down' | null>>({});
  const [speakingId, setSpeakingId] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isGenerating]);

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
                  <div className="relative group/user font-sans text-sm bg-slate-100 dark:bg-[#2f2f2f] text-slate-900 dark:text-[#ececec] px-5 py-2.5 rounded-3xl">
                    <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                    {onEditPrompt && (
                      <div className="absolute -left-9 top-2.5 opacity-0 group-hover/user:opacity-100 transition-opacity">
                        <Tooltip content="Edit message" side="left">
                          <button
                            onClick={() => handleStartEdit(idx, msg.content)}
                            className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-white"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        </Tooltip>
                      </div>
                    )}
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
            <div className="w-7 h-7 rounded-full bg-slate-100 dark:bg-white/10 text-slate-800 dark:text-[#ececec] border border-slate-200 dark:border-white/5 flex items-center justify-center shrink-0 mt-0.5">
              <Sparkles className="w-3.5 h-3.5" />
            </div>

            <div className="flex-1 space-y-2 min-w-0">
              <div className="text-slate-900 dark:text-[#ececec] leading-relaxed">
                <MarkdownRenderer content={msg.content} onOpenCanvas={onOpenCanvas} />
              </div>

              {/* Action Toolbar */}
              {!isGenerating && msg.content && (
                <div className="flex items-center gap-1 text-xs text-slate-400 dark:text-[#8e8e8e] pt-1 opacity-80 group-hover:opacity-100 transition-opacity">
                  <Tooltip content={copiedId === msgId ? 'Copied!' : 'Copy response'} side="bottom">
                    <button
                      onClick={() => handleCopy(msg.content, msgId)}
                      className="p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-white/10 hover:text-slate-700 dark:hover:text-[#ececec] transition-colors"
                    >
                      {copiedId === msgId ? (
                        <Check className="w-3.5 h-3.5 text-blue-500" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </Tooltip>

                  <Tooltip content={isSpeaking ? 'Stop reading' : 'Read aloud'} side="bottom">
                    <button
                      onClick={() => handleToggleSpeak(msg.content, msgId)}
                      className={`p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-white/10 transition-colors ${
                        isSpeaking ? 'text-blue-500 animate-pulse' : 'hover:text-slate-700 dark:hover:text-[#ececec]'
                      }`}
                    >
                      {isSpeaking ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                    </button>
                  </Tooltip>

                  <Tooltip content="Good response" side="bottom">
                    <button
                      onClick={() => handleToggleLike(msgId, 'up')}
                      className={`p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-white/10 transition-colors ${
                        likedState === 'up' ? 'text-blue-500' : 'hover:text-slate-700 dark:hover:text-[#ececec]'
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
                    <Tooltip content="Regenerate response" side="bottom">
                      <button
                        onClick={onRegenerate}
                        className="p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-white/10 hover:text-slate-700 dark:hover:text-[#ececec] transition-colors"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                    </Tooltip>
                  )}
                </div>
              )}
            </div>
          </div>
        );
      })}

      {/* Streaming Indicator */}
      {isGenerating && (
        <div className="flex items-center gap-4">
          <div className="w-7 h-7 rounded-full bg-slate-100 dark:bg-white/10 text-slate-800 dark:text-[#ececec] border border-slate-200 dark:border-white/5 flex items-center justify-center shrink-0 animate-pulse">
            <Sparkles className="w-3.5 h-3.5" />
          </div>
          <div className="w-2 h-2 rounded-full bg-slate-400 dark:bg-white animate-ping" />
        </div>
      )}

      <div ref={bottomRef} />
    </div>
  );
}
