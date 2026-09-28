'use client';

import React, { useEffect, useState, useMemo } from 'react';
import {
  Search,
  SquarePen,
  MessageSquare,
  Settings,
  Activity,
  Share2,
  Sun,
  Moon,
} from 'lucide-react';
import { ConversationSummary } from '../sidebar/Sidebar';
import { useTheme } from '../theme/ThemeProvider';

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  conversations: ConversationSummary[];
  onSelectConversation: (id: string) => void;
  onNewChat: () => void;
  onOpenSettings: () => void;
  onOpenDiagnostics: () => void;
  onOpenExport: () => void;
}

export function CommandPalette({
  isOpen,
  onClose,
  conversations,
  onSelectConversation,
  onNewChat,
  onOpenSettings,
  onOpenDiagnostics,
  onOpenExport,
}: CommandPaletteProps) {
  const { resolvedTheme, setTheme } = useTheme();
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!isOpen) setQuery('');
  }, [isOpen]);

  const actions = useMemo(
    () => [
      {
        id: 'new-chat',
        label: 'New chat',
        icon: SquarePen,
        run: onNewChat,
      },
      {
        id: 'settings',
        label: 'Open settings',
        icon: Settings,
        run: onOpenSettings,
      },
      {
        id: 'diagnostics',
        label: 'Open diagnostics',
        icon: Activity,
        run: onOpenDiagnostics,
      },
      {
        id: 'export',
        label: 'Share & export current chat',
        icon: Share2,
        run: onOpenExport,
      },
      {
        id: 'theme',
        label: `Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} mode`,
        icon: resolvedTheme === 'dark' ? Sun : Moon,
        run: () => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark'),
      },
    ],
    [onNewChat, onOpenSettings, onOpenDiagnostics, onOpenExport, resolvedTheme, setTheme]
  );

  const filteredActions = actions.filter((a) =>
    a.label.toLowerCase().includes(query.toLowerCase())
  );

  const filteredConversations = conversations
    .filter((c) => (c.title || 'New Chat').toLowerCase().includes(query.toLowerCase()))
    .slice(0, 6);

  if (!isOpen) return null;

  const runAction = (fn: () => void) => {
    fn();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-[15vh] bg-black/60 backdrop-blur-sm animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-lg rounded-xl bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.08] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-200 dark:border-white/[0.06]">
          <Search className="w-4 h-4 text-slate-400" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search chats and commands..."
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-[#ededed] placeholder-slate-400 focus:outline-none"
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'Enter') {
                if (filteredConversations.length > 0) {
                  runAction(() => onSelectConversation(filteredConversations[0].id));
                } else if (filteredActions.length > 0) {
                  runAction(filteredActions[0].run);
                }
              }
            }}
          />
          <kbd className="text-[10px] px-1.5 py-0.5 rounded border border-slate-200 dark:border-white/10 text-slate-400">
            ESC
          </kbd>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2">
          {filteredActions.length > 0 && (
            <div className="mb-1">
              <span className="px-2 py-1 text-[10px] font-medium uppercase tracking-wider text-slate-400">
                Actions
              </span>
              {filteredActions.map((action) => {
                const Icon = action.icon;
                return (
                  <button
                    key={action.id}
                    onClick={() => runAction(action.run)}
                    className="w-full flex items-center gap-3 px-2.5 py-2 rounded-lg text-sm text-slate-700 dark:text-[#ededed] hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors"
                  >
                    <Icon className="w-4 h-4 text-slate-400" />
                    <span>{action.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {filteredConversations.length > 0 && (
            <div>
              <span className="px-2 py-1 text-[10px] font-medium uppercase tracking-wider text-slate-400">
                Conversations
              </span>
              {filteredConversations.map((conv) => (
                <button
                  key={conv.id}
                  onClick={() => runAction(() => onSelectConversation(conv.id))}
                  className="w-full flex items-center gap-3 px-2.5 py-2 rounded-lg text-sm text-slate-700 dark:text-[#ededed] hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors"
                >
                  <MessageSquare className="w-4 h-4 text-slate-400" />
                  <span className="truncate">{conv.title || 'New Chat'}</span>
                </button>
              ))}
            </div>
          )}

          {filteredActions.length === 0 && filteredConversations.length === 0 && (
            <div className="p-6 text-center text-xs text-slate-400">No results</div>
          )}
        </div>
      </div>
    </div>
  );
}