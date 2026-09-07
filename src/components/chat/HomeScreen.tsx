'use client';

import React from 'react';
import { MessageComposer } from '../composer/MessageComposer';
import { Edit3, Globe, Code2 } from 'lucide-react';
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

const CHIPS = [
  {
    icon: Edit3,
    label: 'Write or edit',
    prompt: 'Help me write or edit a draft for an important announcement.',
  },
  {
    icon: Globe,
    label: 'Search the web',
    prompt: 'Summarize the latest developments in AI and multi-agent reasoning.',
  },
  {
    icon: Code2,
    label: 'Code or debug',
    prompt: 'Write a TypeScript function to recursively flatten nested JSON objects with strict typing.',
  },
];

export function HomeScreen({
  input,
  setInput,
  onSend,
  onStop,
  isGenerating,
  userName = 'T.boy',
  onOpenVoiceMode,
}: HomeScreenProps) {
  return (
    <div className="flex flex-col items-center justify-center min-h-[70vh] max-w-2xl mx-auto px-4 text-center select-none animate-in fade-in duration-200">
      {/* ChatGPT Personalized Greeting */}
      <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-[#ececec] mb-7">
        Good to see you, {userName}.
      </h1>

      {/* Floating Centered Input Pill */}
      <div className="w-full mb-4">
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

      {/* Minimal Action Chips */}
      <div className="flex flex-wrap items-center justify-center gap-2 max-w-lg mt-1">
        {CHIPS.map((chip, idx) => {
          const Icon = chip.icon;
          return (
            <button
              key={idx}
              onClick={() => onSend(chip.prompt)}
              className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-transparent hover:bg-slate-100 dark:hover:bg-white/5 border border-slate-200 dark:border-white/10 text-xs text-slate-700 dark:text-[#b4b4b4] hover:text-slate-900 dark:hover:text-[#ececec] transition-colors"
            >
              <Icon className="w-3.5 h-3.5 text-slate-400" />
              <span>{chip.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
