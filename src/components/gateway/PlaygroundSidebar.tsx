'use client';

import { useMemo, useState } from 'react';
import {
  Bookmark,
  BookmarkPlus,
  MessageSquarePlus,
  PanelLeftClose,
  Search,
  Trash2,
} from 'lucide-react';

export interface ConversationSummary {
  id: string;
  title: string;
  model: string | null;
  messageCount: number;
  updatedAt: string;
}

export interface PresetSummary {
  id: string;
  name: string;
  description: string | null;
  systemPrompt: string;
  icon: string | null;
}

export function PlaygroundSidebar({
  conversations,
  activeId,
  presets,
  onOpen,
  onNew,
  onDelete,
  onDeleteAll,
  onUsePreset,
  onSavePreset,
  onDeletePreset,
  onClose,
}: {
  conversations: ConversationSummary[];
  activeId: string | null;
  presets: PresetSummary[];
  onOpen: (id: string) => void;
  onNew: () => void;
  onDelete: (id: string) => void;
  onDeleteAll?: () => void;
  onUsePreset: (preset: PresetSummary) => void;
  onSavePreset: () => void;
  onDeletePreset: (id: string) => void;
  onClose?: () => void;
}) {
  const [search, setSearch] = useState('');
  const [confirming, setConfirming] = useState<string | null>(null);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);

  const filteredConversations = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((c) => c.title.toLowerCase().includes(q));
  }, [conversations, search]);

  return (
    <aside
      className="w-64 shrink-0 flex flex-col border-r h-full pb-16 lg:pb-0"
      style={{ borderColor: 'var(--border-color)', background: 'var(--bg-sidebar)' }}
      aria-label="Conversations"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 h-12 border-b" style={{ borderColor: 'var(--border-color)' }}>
        <span className="font-display text-xs font-medium">Conversations</span>
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg transition-colors hover:bg-[var(--bg-surface)]"
            style={{ color: 'var(--text-muted)' }}
            aria-label="Close the conversation list"
          >
            <PanelLeftClose className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {/* New Chat & Search */}
      <div className="p-3 space-y-2">
        <button
          type="button"
          onClick={onNew}
          className="w-full h-9 inline-flex items-center gap-2 px-3 rounded-lg border text-xs font-medium transition-colors hover:bg-[var(--bg-surface)]"
          style={{
            borderColor: 'var(--border-color)',
            background: 'var(--bg-main)',
            color: 'var(--text-primary)',
          }}
        >
          <MessageSquarePlus className="w-4 h-4" strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
          <span>New chat</span>
        </button>

        <div
          className="flex items-center gap-2 h-9 rounded-lg border px-3"
          style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}
        >
          <Search className="w-4 h-4 shrink-0" strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search chats"
            className="w-full bg-transparent text-xs outline-none"
            style={{ color: 'var(--text-primary)' }}
          />
        </div>
      </div>

      {/* Conversation List & Presets */}
      <div className="flex-1 overflow-y-auto px-3 pb-4 space-y-5">
        <section>
          {filteredConversations.length === 0 ? (
            <p className="px-2 py-4 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              {search ? 'No matching chats.' : 'No chats yet. Send a message to start a thread.'}
            </p>
          ) : (
            <ul className="space-y-1">
              {filteredConversations.map((conversation) => {
                const active = conversation.id === activeId;
                return (
                  <li key={conversation.id} className="group relative">
                    <button
                      type="button"
                      onClick={() => onOpen(conversation.id)}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left text-xs font-medium transition-colors ${
                        active ? 'aether-row-active' : ''
                      }`}
                      style={{
                        background: active ? 'var(--accent-subtle)' : 'transparent',
                        color: active ? 'var(--accent)' : 'var(--text-secondary)',
                        border: active ? '1px solid var(--border-strong)' : '1px solid transparent',
                      }}
                      aria-current={active ? 'true' : undefined}
                    >
                      <span className="truncate pr-6">{conversation.title || 'New chat'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (confirming === conversation.id) {
                          onDelete(conversation.id);
                          setConfirming(null);
                        } else {
                          setConfirming(conversation.id);
                        }
                      }}
                      onBlur={() => setConfirming(null)}
                      title={
                        confirming === conversation.id
                          ? 'Click again to confirm deletion'
                          : 'Delete conversation'
                      }
                      className={`absolute right-2 top-1.5 p-1 rounded-md transition-opacity ${
                        confirming === conversation.id
                          ? 'opacity-100'
                          : 'opacity-0 group-hover:opacity-100 focus:opacity-100'
                      }`}
                      style={{
                        color: confirming === conversation.id ? 'var(--danger)' : 'var(--text-muted)',
                        background: 'var(--bg-surface)',
                      }}
                      aria-label={`Delete the conversation ${conversation.title}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Saved System Prompt Presets */}
        <section>
          <div className="flex items-center justify-between px-1 mb-1.5">
            <h2
              className="text-xs font-medium"
              style={{ color: 'var(--text-muted)' }}
            >
              Saved presets
            </h2>
            <button
              type="button"
              onClick={onSavePreset}
              className="p-1 rounded-md transition-colors hover:bg-[var(--bg-surface)]"
              style={{ color: 'var(--text-muted)' }}
              aria-label="Save the current system prompt as a preset"
              title="Save the current system prompt as a preset"
            >
              <BookmarkPlus className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>

          {presets.length === 0 ? (
            <p className="px-1 text-[11px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              Save a system prompt to reuse across chats.
            </p>
          ) : (
            <ul className="space-y-1">
              {presets.map((preset) => (
                <li key={preset.id} className="group relative">
                  <button
                    type="button"
                    onClick={() => onUsePreset(preset)}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-left text-xs transition-colors hover:bg-[var(--bg-surface)]"
                    style={{ color: 'var(--text-secondary)' }}
                    title={preset.systemPrompt}
                  >
                    <Bookmark className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} style={{ color: 'var(--accent)' }} />
                    <span className="truncate pr-5">{preset.name}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onDeletePreset(preset.id)}
                    className="absolute right-1.5 top-1.5 p-1 rounded-md opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
                    style={{ color: 'var(--text-muted)', background: 'var(--bg-surface)' }}
                    aria-label={`Delete the preset ${preset.name}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Footer: Delete All Chats */}
      {conversations.length > 0 && (
        <div
          className="px-3 py-2.5 border-t"
          style={{ borderColor: 'var(--border-color)' }}
        >
          <button
            type="button"
            onClick={() => {
              if (!confirmDeleteAll) {
                setConfirmDeleteAll(true);
                return;
              }
              setConfirmDeleteAll(false);
              if (onDeleteAll) {
                onDeleteAll();
              } else {
                for (const c of conversations) {
                  onDelete(c.id);
                }
              }
            }}
            onBlur={() => setConfirmDeleteAll(false)}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors hover:bg-[var(--bg-surface)]"
            style={{ color: confirmDeleteAll ? 'var(--danger)' : 'var(--text-muted)' }}
          >
            <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
            <span>{confirmDeleteAll ? 'Click again to delete all chats' : 'Delete all chats'}</span>
          </button>
        </div>
      )}
    </aside>
  );
}
