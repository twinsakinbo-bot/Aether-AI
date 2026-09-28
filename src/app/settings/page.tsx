'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Check } from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import { ThemeToggle } from '@/components/theme/ThemeToggle';
import { PERSONAS } from '@/components/chat/PersonaSelector';
import { getUserProfile, saveUserProfile, UserProfile } from '@/lib/auth/user-context';
import { getPreferredModelId, setPreferredModelId } from '@/lib/ai/models';
import { getBillingState } from '@/lib/billing/billing';
import { getMemories, addMemory, removeMemory, MemoryEntry } from '@/lib/memory/memory';
import {
  CustomAgent,
  BUILTIN_AGENTS,
  getCustomAgents,
  addCustomAgent,
  removeCustomAgent,
} from '@/lib/agents/agents';

export default function SettingsPage() {
  const [profile, setProfile] = useState<UserProfile>({
    name: '',
    role: '',
    customInstructions: '',
    isGuest: true,
  });
  const [modelId, setModelId] = useState(PERSONAS[0].id);
  const [planName, setPlanName] = useState('Free');
  const [saved, setSaved] = useState(false);
  const [memories, setMemories] = useState<MemoryEntry[]>([]);
  const [memoryInput, setMemoryInput] = useState('');
  const [agents, setAgents] = useState<CustomAgent[]>([]);
  const [agentName, setAgentName] = useState('');
  const [agentEmoji, setAgentEmoji] = useState('🤖');
  const [agentPrompt, setAgentPrompt] = useState('');

  useEffect(() => {
    const prof = getUserProfile();
    setProfile(prof);
    setModelId(getPreferredModelId());
    const billing = getBillingState();
    setPlanName(billing.planId);
    setMemories(getMemories());
    setAgents(getCustomAgents());
  }, []);

  const handleAddAgent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!agentName.trim() || !agentPrompt.trim()) return;
    setAgents(
      addCustomAgent({
        name: agentName.trim(),
        emoji: agentEmoji || '🤖',
        description: agentPrompt.trim().slice(0, 60),
        systemPrompt: agentPrompt.trim(),
      })
    );
    setAgentName('');
    setAgentEmoji('🤖');
    setAgentPrompt('');
  };

  const handleRemoveAgent = (id: string) => {
    setAgents(removeCustomAgent(id));
  };

  const handleAddMemory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!memoryInput.trim()) return;
    setMemories(addMemory(memoryInput));
    setMemoryInput('');
  };

  const handleRemoveMemory = (id: string) => {
    setMemories(removeMemory(id));
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    saveUserProfile({
      ...profile,
      name: profile.name.trim() || 'Guest',
      plan: planName,
    });
    setPreferredModelId(modelId);
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  };

  return (
    <div className="min-h-screen bg-[#fafafa] dark:bg-[#0a0a0a] text-slate-900 dark:text-[#ededed]">
      <header className="h-14 px-6 flex items-center justify-between border-b border-slate-200 dark:border-white/[0.06]">
        <div className="flex items-center gap-3">
          <Link
            href="/chat"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-[#8a8a8a] dark:hover:text-[#ededed] hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <Logo size="sm" />
          <span className="text-sm font-semibold">Settings</span>
        </div>
        <ThemeToggle />
      </header>

      <form onSubmit={handleSave} className="max-w-xl mx-auto px-6 py-10 space-y-8">
        <section className="space-y-4">
          <h2 className="text-xs font-medium uppercase tracking-wider text-slate-400">Profile</h2>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-[#8a8a8a] mb-1.5">
              Display name
            </label>
            <input
              type="text"
              value={profile.name}
              onChange={(e) => setProfile({ ...profile, name: e.target.value })}
              className="w-full bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.08] rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-slate-400 dark:focus:border-white/25"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-[#8a8a8a] mb-1.5">
              Role / background
            </label>
            <input
              type="text"
              value={profile.role || ''}
              onChange={(e) => setProfile({ ...profile, role: e.target.value })}
              className="w-full bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.08] rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-slate-400 dark:focus:border-white/25"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-[#8a8a8a] mb-1.5">
              Custom instructions
            </label>
            <textarea
              value={profile.customInstructions || ''}
              onChange={(e) => setProfile({ ...profile, customInstructions: e.target.value })}
              rows={4}
              className="w-full bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.08] rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-slate-400 dark:focus:border-white/25 resize-none"
            />
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-xs font-medium uppercase tracking-wider text-slate-400">
            Memory
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#8a8a8a]">
            Facts Aether will remember across every conversation.
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              value={memoryInput}
              onChange={(e) => setMemoryInput(e.target.value)}
              placeholder="e.g. I prefer TypeScript and concise answers"
              className="flex-1 bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.08] rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-slate-400 dark:focus:border-white/25"
            />
            <button
              type="button"
              onClick={handleAddMemory}
              className="px-3.5 py-2 rounded-lg bg-[#111111] dark:bg-[#ededed] text-white dark:text-[#0a0a0a] text-xs font-medium hover:opacity-90 transition-opacity"
            >
              Add
            </button>
          </div>
          {memories.length > 0 && (
            <ul className="space-y-2">
              {memories.map((m) => (
                <li
                  key={m.id}
                  className="flex items-start justify-between gap-3 p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] text-xs"
                >
                  <span className="text-slate-700 dark:text-[#b4b4b4] leading-relaxed">{m.text}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveMemory(m.id)}
                    className="text-slate-400 hover:text-rose-500 transition-colors shrink-0"
                    aria-label="Remove memory"
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-3">
          <h2 className="text-xs font-medium uppercase tracking-wider text-slate-400">
            Agents
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#8a8a8a]">
            Reusable personas with their own instructions. Built-in ones are always available.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {BUILTIN_AGENTS.map((a) => (
              <div
                key={a.id}
                className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08]"
              >
                <span className="text-lg">{a.emoji}</span>
                <span className="block text-sm font-medium mt-1">{a.name}</span>
                <span className="block text-[11px] text-slate-500 dark:text-[#8a8a8a] mt-0.5">
                  {a.description}
                </span>
              </div>
            ))}
          </div>

          <form onSubmit={handleAddAgent} className="space-y-2 pt-1">
            <div className="flex gap-2">
              <input
                type="text"
                value={agentEmoji}
                onChange={(e) => setAgentEmoji(e.target.value)}
                maxLength={2}
                className="w-12 text-center bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.08] rounded-lg py-2 text-sm focus:outline-none focus:border-slate-400 dark:focus:border-white/25"
                aria-label="Agent emoji"
              />
              <input
                type="text"
                value={agentName}
                onChange={(e) => setAgentName(e.target.value)}
                placeholder="Agent name"
                className="flex-1 bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.08] rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-slate-400 dark:focus:border-white/25"
              />
            </div>
            <textarea
              value={agentPrompt}
              onChange={(e) => setAgentPrompt(e.target.value)}
              placeholder="Instructions this agent should follow…"
              rows={3}
              className="w-full bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.08] rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-slate-400 dark:focus:border-white/25 resize-none"
            />
            <button
              type="button"
              onClick={handleAddAgent}
              className="px-3.5 py-2 rounded-lg bg-[#111111] dark:bg-[#ededed] text-white dark:text-[#0a0a0a] text-xs font-medium hover:opacity-90 transition-opacity"
            >
              Add agent
            </button>
          </form>

          {agents.length > 0 && (
            <ul className="space-y-2">
              {agents.map((a) => (
                <li
                  key={a.id}
                  className="flex items-start justify-between gap-3 p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] text-xs"
                >
                  <span className="text-slate-700 dark:text-[#b4b4b4] leading-relaxed">
                    {a.emoji} <strong className="text-slate-900 dark:text-[#ededed]">{a.name}</strong> — {a.systemPrompt}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemoveAgent(a.id)}
                    className="text-slate-400 hover:text-rose-500 transition-colors shrink-0"
                    aria-label="Remove agent"
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-3">
          <h2 className="text-xs font-medium uppercase tracking-wider text-slate-400">
            Plan & billing
          </h2>
          <div className="flex items-center justify-between p-3 rounded-lg border border-slate-200 dark:border-white/[0.08]">
            <div>
              <span className="text-sm font-medium capitalize">{planName} plan</span>
              <p className="text-xs text-slate-500 dark:text-[#8a8a8a] mt-0.5">
                Manage your subscription and usage.
              </p>
            </div>
            <Link
              href="/billing"
              className="px-3 py-1.5 rounded-lg bg-[#111111] dark:bg-[#ededed] text-white dark:text-[#0a0a0a] text-xs font-medium hover:opacity-90 transition-opacity"
            >
              Manage
            </Link>
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-xs font-medium uppercase tracking-wider text-slate-400">
            Default model
          </h2>
          <div className="space-y-2">
            {PERSONAS.map((p) => {
              const Icon = p.icon;
              const isSelected = p.id === modelId;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setModelId(p.id)}
                  className={`w-full flex items-start gap-3 p-3 rounded-lg border text-left transition-colors ${
                    isSelected
                      ? 'border-slate-400 dark:border-white/25 bg-slate-50 dark:bg-white/[0.04]'
                      : 'border-slate-200 dark:border-white/[0.08] hover:bg-slate-50 dark:hover:bg-white/[0.02]'
                  }`}
                >
                  <Icon className="w-4 h-4 text-slate-500 dark:text-[#8a8a8a] mt-0.5" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium">{p.name}</span>
                      {isSelected && <Check className="w-4 h-4 text-slate-700 dark:text-[#ededed]" />}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-[#8a8a8a] mt-0.5">
                      {p.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        <div className="flex items-center gap-3">
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-[#111111] dark:bg-[#ededed] text-white dark:text-[#0a0a0a] text-sm font-medium hover:opacity-90 transition-opacity"
          >
            Save changes
          </button>
          {saved && (
            <span className="text-xs text-emerald-500 flex items-center gap-1">
              <Check className="w-3.5 h-3.5" /> Saved
            </span>
          )}
        </div>
      </form>
    </div>
  );
}