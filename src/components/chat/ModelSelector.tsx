'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { ChevronDown, Check, Zap, Crown, Lock } from 'lucide-react';

interface GatewayModel {
  id: string;
  name?: string;
  provider?: string;
  isFree?: boolean;
  planRequired?: 'free' | 'pro' | 'team';
}

interface ModelOption {
  id: string;
  name: string;
  shortName: string;
  provider: string;
  isFree: boolean;
  locked: boolean;
}

const PLAN_RANK: Record<string, number> = { free: 0, pro: 1, team: 2 };

interface ModelSelectorProps {
  selectedModel: string;
  onSelectModel: (modelId: string) => void;
  plan?: string;
  onUpgradeRequired?: (modelId: string) => void;
  disabled?: boolean;
}

export function ModelSelector({
  selectedModel,
  onSelectModel,
  plan = 'free',
  onUpgradeRequired,
  disabled,
}: ModelSelectorProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [models, setModels] = useState<ModelOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const loadModels = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/ai-gateway/models?type=chat');
      if (!res.ok) {
        throw new Error(`Failed to load models: ${res.status}`);
      }
      const data = await res.json();
      const list: GatewayModel[] = Array.isArray(data) ? data : data.data || [];
      const rank = PLAN_RANK[plan] ?? 0;

      const options: ModelOption[] = list.map((m) => {
        const parts = m.id.split('/');
        const shortName = parts[parts.length - 1] || m.id;
        const provider = m.provider || parts[0] || '';
        const required = m.planRequired || (m.isFree ? 'free' : 'pro');
        const locked = rank < (PLAN_RANK[required] ?? 1);
        return {
          id: m.id,
          name: m.name || shortName,
          shortName,
          provider,
          isFree: required === 'free',
          locked,
        };
      });

      setModels(options);
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [plan]);

  useEffect(() => {
    loadModels();
  }, [loadModels]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const selectedModelOption = models.find((m) => m.id === selectedModel) || null;

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={() => !disabled && setIsOpen(!isOpen)}
        disabled={disabled}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        className={`flex items-center gap-2 px-3 py-1.5 rounded-xl transition-all text-slate-800 dark:text-slate-200 font-semibold text-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-400 ${
          disabled
            ? 'opacity-50 cursor-not-allowed'
            : 'hover:bg-slate-100 dark:hover:bg-white/10'
        }`}
      >
        {selectedModelOption ? (
          <>
            {selectedModelOption.isFree && <Zap className="w-4 h-4 text-yellow-500" />}
            <span>{selectedModelOption.shortName}</span>
          </>
        ) : (
          <span>{selectedModel.split('/').pop()}</span>
        )}
        {!disabled && <ChevronDown className="w-4 h-4 text-slate-400" />}
      </button>

      {isOpen && !disabled && (
        <div
          role="listbox"
          className="absolute left-0 top-full mt-1.5 w-80 max-h-96 overflow-y-auto rounded-2xl bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/10 shadow-2xl z-50 p-1.5 space-y-1 animate-in fade-in duration-150"
        >
          <div className="px-3 py-1.5 text-[11px] font-semibold text-slate-400 uppercase tracking-wider sticky top-0 bg-white dark:bg-[#141414]">
            Available Models
          </div>

          {loading && (
            <div className="px-3 py-4 text-center text-sm text-slate-500">Loading models...</div>
          )}

          {error && <div className="px-3 py-4 text-center text-sm text-red-500">{error}</div>}

          {!loading && !error && models.length === 0 && (
            <div className="px-3 py-4 text-center text-sm text-slate-500">
              No models available.
            </div>
          )}

          {!loading &&
            !error &&
            models.map((model) => {
              const isSelected = model.id === selectedModel;
              return (
                <button
                  key={model.id}
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    if (model.locked) {
                      onUpgradeRequired?.(model.id);
                      return;
                    }
                    onSelectModel(model.id);
                    setIsOpen(false);
                  }}
                  className={`w-full flex items-start gap-3 p-2.5 rounded-xl text-left transition-all ${
                    isSelected
                      ? 'bg-slate-100 dark:bg-white/[0.08] text-slate-900 dark:text-white'
                      : 'hover:bg-slate-50 dark:hover:bg-white/5 text-slate-700 dark:text-slate-300'
                  } ${model.locked ? 'opacity-60' : ''}`}
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold flex items-center gap-1.5">
                        {model.isFree ? (
                          <Zap className="w-3.5 h-3.5 text-yellow-500 flex-shrink-0" />
                        ) : (
                          <Crown className="w-3.5 h-3.5 text-amber-600 flex-shrink-0" />
                        )}
                        <span className="truncate">{model.name}</span>
                        {model.locked && <Lock className="w-3 h-3 text-amber-600 flex-shrink-0" />}
                      </span>
                      {isSelected && (
                        <Check className="w-4 h-4 text-slate-700 dark:text-[#ededed] flex-shrink-0" />
                      )}
                    </div>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 uppercase">
                        {model.provider}
                      </span>
                      {model.isFree ? (
                        <span className="text-[10px] font-semibold text-yellow-600 dark:text-yellow-400">
                          FREE
                        </span>
                      ) : (
                        <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                          {model.locked ? 'UPGRADE' : 'PRO'}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
        </div>
      )}
    </div>
  );
}