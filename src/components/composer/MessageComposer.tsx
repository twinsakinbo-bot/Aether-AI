'use client';

import React, { useRef, useEffect, useState } from 'react';
import {
  ArrowUp,
  Plus,
  Square,
  Mic,
  MicOff,
  FileText,
  X,
  AudioWaveform,
} from 'lucide-react';
import {
  parseUploadedFile,
  ExtractedFileAttachment,
  formatFileSize,
} from '@/lib/utils/file-parser';
import { Tooltip } from '../ui/Tooltip';

interface MessageComposerProps {
  input: string;
  setInput: (value: string) => void;
  onSend: (text: string, attachments?: ExtractedFileAttachment[]) => void;
  onStop: () => void;
  isGenerating: boolean;
  centered?: boolean;
  onOpenVoiceMode?: () => void;
}

const SLASH_COMMANDS = [
  { command: '/summarize', description: 'Summarize the attached document or text' },
  { command: '/explain', description: 'Explain the topic in simple terms' },
  { command: '/code', description: 'Write or debug code' },
  { command: '/translate', description: 'Translate text into another language' },
  { command: '/search', description: 'Search the web for current information' },
  { command: '/image', description: 'Generate an image from a description' },
];

export function MessageComposer({
  input,
  setInput,
  onSend,
  onStop,
  isGenerating,
  centered = false,
  onOpenVoiceMode,
}: MessageComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [attachments, setAttachments] = useState<ExtractedFileAttachment[]>([]);
  const [isListening, setIsListening] = useState(false);
  const [showCommands, setShowCommands] = useState(false);
  const [isFocused, setIsFocused] = useState(false);

  // Auto-resize textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(
        textareaRef.current.scrollHeight,
        200
      )}px`;
    }
  }, [input]);

  useEffect(() => {
    setShowCommands(input.startsWith('/') && !input.includes(' '));
  }, [input]);

  const filteredCommands = SLASH_COMMANDS.filter((c) =>
    c.command.startsWith(input.toLowerCase())
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (showCommands && filteredCommands.length > 0 && (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey))) {
      e.preventDefault();
      setInput(`${filteredCommands[0].command} `);
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if ((input.trim() || attachments.length > 0) && !isGenerating) {
        handleSend();
      }
    }
  };

  const handleSend = () => {
    if (!input.trim() && attachments.length === 0) return;
    onSend(input, attachments);
    setAttachments([]);
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isGenerating) {
      onStop();
    } else {
      handleSend();
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    for (let i = 0; i < files.length; i++) {
      try {
        const parsed = await parseUploadedFile(files[i]);
        setAttachments((prev) => [...prev, parsed]);
      } catch {
        // Ignore unreadable
      }
    }

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleRemoveAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== id));
  };

  const toggleVoiceInput = () => {
    if (typeof window === 'undefined') return;

    /* eslint-disable @typescript-eslint/no-explicit-any */
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      alert('Speech recognition is not supported in this browser.');
      return;
    }

    if (isListening) {
      setIsListening(false);
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.lang = 'en-US';

      recognition.onstart = () => setIsListening(true);
      recognition.onend = () => setIsListening(false);

      recognition.onresult = (event: any) => {
        const transcript = Array.from(event.results)
          .map((res: any) => res[0].transcript)
          .join('');
        setInput(transcript);
      };

      recognition.start();
    } catch {
      setIsListening(false);
    }
  };

  const hasText = Boolean(input.trim() || attachments.length > 0);

  return (
    <div className={`w-full max-w-2xl mx-auto ${centered ? 'px-0' : 'px-4 pb-4 pt-2'}`}>
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".txt,.md,.json,.csv,.py,.js,.ts,.html,.css,.xml,image/*"
        onChange={handleFileChange}
        className="hidden"
      />

      <form
        onSubmit={handleFormSubmit}
        className={`relative rounded-2xl border flex flex-col transition-all duration-200 ${centered ? 'py-1' : ''}`}
        style={{
          background: 'var(--composer-bg)',
          borderColor: isFocused ? 'var(--ring)' : 'var(--composer-border)',
          boxShadow: isFocused
            ? '0 4px 20px -6px rgba(0, 102, 255, 0.22)'
            : '0 2px 12px -4px rgba(0,0,0,0.18)',
        }}
        onFocus={() => setIsFocused(true)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setIsFocused(false);
        }}
      >
        {showCommands && filteredCommands.length > 0 && (
          <div className="absolute bottom-full left-0 right-0 mb-2 rounded-xl bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.08] shadow-lg overflow-hidden z-20">
            {filteredCommands.map((c) => (
              <button
                key={c.command}
                type="button"
                onClick={() => setInput(`${c.command} `)}
                className="w-full flex items-center gap-3 px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-white/[0.04] transition-colors"
              >
                <span className="text-xs font-mono text-slate-700 dark:text-[#ededed]">{c.command}</span>
                <span className="text-xs text-slate-400 truncate">{c.description}</span>
              </button>
            ))}
          </div>
        )}
        {/* Attachment Badges */}
        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-2 px-4 pt-3 pb-1 border-b border-slate-200/60 dark:border-white/5">
            {attachments.map((att) => (
              <div
                key={att.id}
                className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white dark:bg-white/10 border border-slate-200 dark:border-white/5 text-xs text-slate-800 dark:text-[#ececec] shadow-sm"
              >
                <FileText className="w-3.5 h-3.5 text-slate-400" />
                <span className="font-medium truncate max-w-[120px]">{att.name}</span>
                <span className="text-[10px] text-slate-400">({formatFileSize(att.size)})</span>
                <button
                  type="button"
                  onClick={() => handleRemoveAttachment(att.id)}
                  className="p-0.5 rounded-full hover:bg-slate-200 dark:hover:bg-white/20 text-slate-400 hover:text-slate-700 dark:hover:text-white"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-center w-full min-h-[52px]">
          {/* Plus button */}
          <Tooltip content="Attach files" side="top">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="p-3 text-slate-400 hover:text-slate-700 dark:hover:text-white transition-colors shrink-0 pl-4"
            >
              <Plus className="w-5 h-5" />
            </button>
          </Tooltip>

          {/* Text input */}
          <textarea
            ref={textareaRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={isListening ? 'Listening...' : 'Message Aether'}
            rows={1}
            className="w-full resize-none bg-transparent px-2 py-3.5 pr-28 text-sm text-slate-900 dark:text-[#ececec] placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none max-h-48 overflow-y-auto leading-relaxed"
          />

          {/* Action cluster on right */}
          <div className="flex items-center gap-1.5 absolute right-3 bottom-2.5">

            {/* Mic voice dictation */}
            <Tooltip content={isListening ? 'Stop recording' : 'Dictate with voice'} side="top">
              <button
                type="button"
                onClick={toggleVoiceInput}
                className={`p-1.5 rounded-full transition-all ${
                  isListening
                    ? 'bg-rose-500 text-white animate-pulse'
                    : 'text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200/50 dark:hover:bg-white/10'
                }`}
              >
                {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
            </Tooltip>

            {/* Stop / Send / Audio Waveform Circle */}
            {isGenerating ? (
              <Tooltip content="Stop generating" side="top">
                <button
                  type="button"
                  onClick={onStop}
                  className="w-8 h-8 rounded-full flex items-center justify-center transition-all shadow-md"
                  style={{ background: 'var(--text-primary)', color: 'var(--bg-main)' }}
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                </button>
              </Tooltip>
            ) : hasText ? (
              <Tooltip content="Send prompt" side="top">
                <button
                  type="submit"
                  className="w-8 h-8 rounded-full flex items-center justify-center transition-all hover:brightness-110 hover:scale-105"
                  style={{
                    background: 'var(--accent)',
                    color: 'var(--accent-contrast)',
                    boxShadow: '0 4px 14px -4px rgba(0, 102, 255, 0.75)',
                  }}
                >
                  <ArrowUp className="w-4 h-4 stroke-[2.5]" />
                </button>
              </Tooltip>
            ) : (
              /* Signature voice circle */
              <Tooltip content="Open Voice Mode" side="top">
                <button
                  type="button"
                  onClick={() => {
                    if (onOpenVoiceMode) {
                      onOpenVoiceMode();
                    } else {
                      toggleVoiceInput();
                    }
                  }}
                  className="w-8 h-8 rounded-full flex items-center justify-center hover:brightness-110 transition-all"
                  style={{
                    background: 'var(--accent)',
                    color: 'var(--accent-contrast)',
                    boxShadow: '0 4px 14px -4px rgba(0, 102, 255, 0.6)',
                  }}
                >
                  <AudioWaveform className="w-4 h-4" />
                </button>
              </Tooltip>
            )}
          </div>
        </div>
      </form>

      {!centered && (
        <p className="text-center text-[11px] text-slate-400 dark:text-[#8e8e8e] mt-2 select-none">
          Aether can make mistakes. Check important info.
        </p>
      )}
    </div>
  );
}
