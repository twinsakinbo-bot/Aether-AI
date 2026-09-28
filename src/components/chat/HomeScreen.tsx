'use client';

import React from 'react';
import { MessageComposer } from '../composer/MessageComposer';
import { PenLine, Search, Terminal, Lightbulb } from 'lucide-react';
import { ExtractedFileAttachment } from '@/lib/utils/file-parser';

interface HomeScreenProps {
  input: string;
  setInput: (value: string) => void;
  onSend: (text: string, attachments?: ExtractedFileAttachment[]) => void;
  onStop: () => void;
  isGenerating: boolean;
  userName?: string;
  onOpenVoiceMode?: () => void;
}

const SUGGESTIONS = [
  {
    icon: PenLine,
    title: 'Draft & edit',
    subtitle: 'Write or refine an announcement',
    prompt: 'Help me write or edit a draft for an important announcement.',
  },
  {
    icon: Search,
    title: 'Research a topic',
    subtitle: 'Summarize the latest developments',
    prompt: 'Summarize the latest developments in AI and multi-agent reasoning.',
  },
  {
    icon: Terminal,
    title: 'Write code',
    subtitle: 'Build, debug, or refactor',
    prompt: 'Write a TypeScript function to recursively flatten nested JSON objects with strict typing.',
  },
  {
    icon: Lightbulb,
    title: 'Brainstorm ideas',
    subtitle: 'Explore angles and options',
    prompt: 'Brainstorm five product ideas for a developer productivity tool.',
  },
];

export function HomeScreen({
  input,
  setInput,
  onSend,
  onStop,
  isGenerating,
  userName,
  onOpenVoiceMode,
}: HomeScreenProps) {
  return (
    <div className="relative flex flex-col items-center justify-center min-h-[75vh] max-w-2xl mx-auto px-4 select-none animate-in fade-in duration-200">
      <div className="aether-glow absolute inset-0 -z-10 pointer-events-none" aria-hidden="true" />

      <div className="w-10 h-10 rounded-2xl flex items-center justify-center mb-5"
        style={{ background: 'var(--accent-subtle)' }}
      >
        <SparkleIcon />
      </div>

      <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight mb-9 text-center">
        {userName ? (
          <>
            What can I help with,{' '}
            <span className="aether-gradient-text">{userName}</span>?
          </>
        ) : (
          <>
            What can I help <span className="aether-gradient-text">with</span>?
          </>
        )}
      </h1>

      <div className="w-full mb-6">
        <MessageComposer
          input={input}
          setInput={setInput}
          onSend={onSend}
          onStop={onStop}
          isGenerating={isGenerating}
          centered={true}
          onOpenVoiceMode={onOpenVoiceMode}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full max-w-xl">
        {SUGGESTIONS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.title}
              onClick={() => onSend(item.prompt)}
              className="aether-card group flex items-start gap-3 p-3.5 text-left"
            >
              <div
                className="p-2 rounded-xl shrink-0 transition-colors"
                style={{
                  background: 'var(--accent-subtle)',
                  color: 'var(--accent)',
                }}
              >
                <Icon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <span className="block text-sm font-medium">{item.title}</span>
                <span className="block text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                  {item.subtitle}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function SparkleIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" className="w-5 h-5" style={{ color: 'var(--accent)' }} aria-hidden="true">
      <path
        d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"
        fill="currentColor"
      />
    </svg>
  );
}