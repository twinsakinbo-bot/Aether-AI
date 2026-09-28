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
    <div className="flex flex-col items-center justify-center min-h-[75vh] max-w-2xl mx-auto px-4 select-none animate-in fade-in duration-200">
      <h1 className="text-2xl sm:text-3xl font-medium tracking-tight text-slate-900 dark:text-[#ededed] mb-9 text-center">
        {userName ? `What can I help with, ${userName}?` : 'What can I help with?'}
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

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full max-w-xl">
        {SUGGESTIONS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.title}
              onClick={() => onSend(item.prompt)}
              className="group flex items-start gap-3 p-3 rounded-xl text-left border border-slate-200 dark:border-white/[0.08] hover:bg-slate-50 dark:hover:bg-white/[0.04] hover:border-slate-300 dark:hover:border-white/[0.14] transition-colors"
            >
              <div className="p-1.5 rounded-lg bg-slate-100 dark:bg-white/[0.06] text-slate-500 dark:text-[#8a8a8a] group-hover:text-slate-900 dark:group-hover:text-[#ededed] transition-colors shrink-0">
                <Icon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <span className="block text-sm font-medium text-slate-800 dark:text-[#ededed]">
                  {item.title}
                </span>
                <span className="block text-xs text-slate-500 dark:text-[#8a8a8a] mt-0.5">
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