'use client';

import { useState } from 'react';
import {
  MessageSquarePlus,
  MessageSquare,
  Trash2,
  Sparkles,
  Bookmark,
  BookmarkPlus,
  X,
} from 'lucide-react';

/**
 * The playground's own sidebar.
 *
 * The conversations are the point of it. A playground that forgets the last
 * thing you tried is a prompt box, and a prompt box is not a place to work.
 */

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

/** "2 minutes ago", "yesterday", or the date. */
function when(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';

  const diff = Date.now() - date.getTime();
  const minutes = Math.round(diff / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d ago`;

  return new Intl.DateTimeFormat('en-US', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(date);
}

export function PlaygroundSidebar({
  conversations,
  activeId,
  presets,
  onOpen,
  onNew,
  onDelete,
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
  onUsePreset: (preset: PresetSummary) => void;
  onSavePreset: () => void;
  onDeletePreset: (id: string) => void;
  onClose?: () => void;
}) {
  const [confirming, setConfirming] = useState<string | null>(null);

  return (
    <aside
      className="w-64 shrink-0 flex flex-col border-r"
      style={{ borderColor: 'var(--border-color)', background: 'var(--bg-sidebar)' }}
      aria-label="Conversations"
    >
      <div className="flex items-center gap-2 px-3 py-3">
        <button
          type="button"
          onClick={onNew}
          className="flex-1 inline-flex items-center gap-2 px-3 py-2 rounded-xl text-[13px] font-medium transition-colors"
          style={{
            background: 'var(--accent)',
            color: 'var(--accent-contrast)',
          }}
        >
          <MessageSquarePlus className="w-4 h-4" aria-hidden="true" />
          New chat
        </button>
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg xl:hidden"
            style={{ color: 'var(--text-muted)' }}
            aria-label="Close the conversation list"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      <div className="flex-1 overflow-y-auto px-2 pb-4 space-y-5">
        {/* conversations */}
        <section>
          <h2
            className="text-[10px] font-mono uppercase tracking-wider px-2 mb-2"
            style={{ color: 'var(--text-muted)' }}
          >
            Chats
          </h2>

          {conversations.length === 0 ? (
            <p className="px-2 text-[12px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              Nothing yet. Send a prompt and it lands here.
            </p>
          ) : (
            <ul className="space-y-0.5">
              {conversations.map((conversation) => {
                const active = conversation.id === activeId;
                return (
                  <li key={conversation.id} className="group relative">
                    <button
                      type="button"
                      onClick={() => onOpen(conversation.id)}
                      className="w-full flex items-start gap-2.5 px-2.5 py-2 rounded-lg text-left transition-colors"
                      style={{
                        background: active ? 'var(--accent-subtle)' : 'transparent',
                        color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                      }}
                      aria-current={active ? 'true' : undefined}
                    >
                      <MessageSquare
                        className="w-3.5 h-3.5 mt-0.5 shrink-0"
                        style={{ color: active ? 'var(--accent)' : 'var(--text-muted)' }}
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[12.5px] truncate">{conversation.title}</span>
                        <span
                          className="block text-[10.5px] mt-0.5"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {when(conversation.updatedAt)}
                          {conversation.messageCount > 0
                            ? ` · ${conversation.messageCount} message${conversation.messageCount === 1 ? '' : 's'}`
                            : ''}
                        </span>
                      </span>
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
                      className={`absolute right-1.5 top-1.5 p-1 rounded-md transition-opacity ${
                        confirming === conversation.id
                          ? 'opacity-100'
                          : 'opacity-0 group-hover:opacity-100 focus:opacity-100'
                      }`}
                      style={{
                        color:
                          confirming === conversation.id
                            ? 'var(--accent)'
                            : 'var(--text-muted)',
                        background:
                          confirming === conversation.id
                            ? 'var(--accent-subtle)'
                            : 'var(--bg-surface)',
                      }}
                      aria-label={`Delete the conversation ${conversation.title}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* presets */}
        <section>
          <div className="flex items-center justify-between px-2 mb-2">
            <h2
              className="text-[10px] font-mono uppercase tracking-wider"
              style={{ color: 'var(--text-muted)' }}
            >
              Presets
            </h2>
            <button
              type="button"
              onClick={onSavePreset}
              className="p-1 rounded-md transition-colors hover:bg-[var(--bg-surface)]"
              style={{ color: 'var(--text-muted)' }}
              aria-label="Save the current system prompt as a preset"
              title="Save the current system prompt as a preset"
            >
              <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {presets.length === 0 ? (
            <p className="px-2 text-[12px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              A saved system prompt you can start a chat from.
            </p>
          ) : (
            <ul className="space-y-0.5">
              {presets.map((preset) => (
                <li key={preset.id} className="group relative">
                  <button
                    type="button"
                    onClick={() => onUsePreset(preset)}
                    className="w-full flex items-start gap-2.5 px-2.5 py-2 rounded-lg text-left transition-colors hover:bg-[var(--bg-surface)]"
                    style={{ color: 'var(--text-secondary)' }}
                    title={preset.systemPrompt}
                  >
                    <span className="text-[13px] shrink-0" aria-hidden="true">
                      {preset.icon || <Bookmark className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[12.5px] truncate">{preset.name}</span>
                      {preset.description ? (
                        <span
                          className="block text-[10.5px] truncate mt-0.5"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {preset.description}
                        </span>
                      ) : null}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onDeletePreset(preset.id)}
                    className="absolute right-1.5 top-1.5 p-1 rounded-md opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
                    style={{ color: 'var(--text-muted)', background: 'var(--bg-surface)' }}
                    aria-label={`Delete the preset ${preset.name}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <div
        className="px-4 py-3 border-t text-[11px]"
        style={{ borderColor: 'var(--border-color)', color: 'var(--text-muted)' }}
      >
        <span className="inline-flex items-center gap-1.5">
          <Sparkles className="w-3 h-3" aria-hidden="true" />
          Every message is metered against your plan
        </span>
      </div>
    </aside>
  );
}
