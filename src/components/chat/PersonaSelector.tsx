'use client';

import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, Sparkles, Code, BookOpen, PenTool, Check } from 'lucide-react';

export interface Persona {
  id: string;
  name: string;
  badge: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  systemPrompt: string;
}

export const PERSONAS: Persona[] = [
  {
    id: 'default',
    name: 'Aether 4o',
    badge: 'Smart & Fast',
    description: 'Great for everyday tasks, code, creative writing & logic.',
    icon: Sparkles,
    systemPrompt: `You are Aether, a highly capable AI assistant. Give accurate answers and explain complex ideas clearly.`,
  },
  {
    id: 'developer',
    name: 'Aether Developer',
    badge: 'Coding Specialist',
    description: 'Specialized in production code, strict types, patterns & tests.',
    icon: Code,
    systemPrompt: `You are Aether acting as a Senior Staff Software Engineer. Provide production-ready, clean, well-typed code, robust error handling, and architectural trade-offs.`,
  },
  {
    id: 'academic',
    name: 'Aether Researcher',
    badge: 'Deep Analysis',
    description: 'Specialized in structured research, logic & conceptual breakdowns.',
    icon: BookOpen,
    systemPrompt: `You are Aether acting as a Distinguished Researcher. Analyze topics thoroughly with structured headings, rigorous logic, and clear conceptual framework breakdowns.`,
  },
  {
    id: 'writer',
    name: 'Aether Copywriter',
    badge: 'Creative Copy',
    description: 'Specialized in engaging storytelling, persuasive copy & writing.',
    icon: PenTool,
    systemPrompt: `You are Aether acting as a Master Copywriter. Write engaging, vivid, persuasive, and imaginative copy tailored strictly to the user's intent.`,
  },
];

interface PersonaSelectorProps {
  selectedPersona: Persona;
  onSelectPersona: (persona: Persona) => void;
}

export function PersonaSelector({ selectedPersona, onSelectPersona }: PersonaSelectorProps) {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2 px-3 py-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 transition-all text-slate-800 dark:text-slate-200 font-semibold text-lg"
      >
        <div className="flex items-center gap-1.5">
          <span>{selectedPersona.name}</span>
          <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
            {selectedPersona.badge}
          </span>
        </div>
        <ChevronDown className="w-4 h-4 text-slate-400" />
      </button>

      {isOpen && (
        <div className="absolute left-0 top-full mt-1.5 w-72 rounded-2xl bg-white/90 dark:bg-[#181c28]/95 backdrop-blur-xl border border-slate-200 dark:border-white/10 shadow-2xl z-50 p-1.5 space-y-1 animate-in fade-in duration-150">
          <div className="px-3 py-1.5 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
            Select Model & Persona
          </div>
          {PERSONAS.map((p) => {
            const PIcon = p.icon;
            const isSelected = p.id === selectedPersona.id;
            return (
              <button
                key={p.id}
                onClick={() => {
                  onSelectPersona(p);
                  setIsOpen(false);
                }}
                className={`w-full flex items-start gap-3 p-2.5 rounded-xl text-left transition-all ${
                  isSelected
                    ? 'bg-cyan-500/10 dark:bg-white/10 text-slate-900 dark:text-white'
                    : 'hover:bg-slate-50 dark:hover:bg-white/5 text-slate-700 dark:text-slate-300'
                }`}
              >
                <div className="p-1.5 rounded-lg bg-cyan-500/10 text-cyan-500 shrink-0 mt-0.5">
                  <PIcon className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold">{p.name}</span>
                    {isSelected && <Check className="w-4 h-4 text-cyan-500" />}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 mt-0.5">
                    {p.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
