'use client';

import React, { useState } from 'react';
import {
  SquarePen,
  MessageSquare,
  Search,
  Trash2,
  Activity,
  PanelLeftClose,
  X,
  Pin,
  PinOff,
  Edit2,
  Check,
  Folder,
  CreditCard,
} from 'lucide-react';
import Link from 'next/link';
import { ThemeToggle } from '../theme/ThemeToggle';
import { UserProfile } from '@/lib/auth/user-context';
import { Tooltip } from '../ui/Tooltip';
import { Logo } from '../ui/Logo';

export interface ConversationSummary {
  id: string;
  title: string;
  pinned?: boolean;
  archived?: boolean;
  folder?: string | null;
  tags?: string | null;
  createdAt: string;
  updatedAt: string;
}

interface SidebarProps {
  conversations: ConversationSummary[];
  activeId: string | null;
  userProfile: UserProfile;
  onSelectConversation: (id: string) => void;
  onNewChat: () => void;
  onDeleteConversation: (id: string) => void;
  onTogglePinConversation: (id: string, currentPinned: boolean) => void;
  onRenameConversation: (id: string, newTitle: string) => void;
  onMoveToFolder?: (id: string, folder: string | null) => void;
  onOpenDiagnostics: () => void;
  onOpenAuthModal: () => void;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
}

export function Sidebar({
  conversations,
  activeId,
  userProfile,
  onSelectConversation,
  onNewChat,
  onDeleteConversation,
  onTogglePinConversation,
  onRenameConversation,
  onMoveToFolder,
  onOpenDiagnostics,
  onOpenAuthModal,
  searchQuery,
  setSearchQuery,
  isOpen,
  setIsOpen,
}: SidebarProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitleBuffer, setEditTitleBuffer] = useState('');
  const [activeFolder, setActiveFolder] = useState<string | null>(null);
  const [folderEditId, setFolderEditId] = useState<string | null>(null);
  const [folderBuffer, setFolderBuffer] = useState('');

  const folders = Array.from(
    new Set(conversations.map((c) => c.folder).filter((f): f is string => Boolean(f)))
  ).sort();

  const visibleConversations = activeFolder
    ? conversations.filter((c) => c.folder === activeFolder)
    : conversations;

  // Chronological grouping
  const now = new Date().getTime();
  const oneDay = 24 * 60 * 60 * 1000;
  const sevenDays = 7 * oneDay;

  const pinnedConversations = visibleConversations.filter((c) => c.pinned);
  const unpinned = visibleConversations.filter((c) => !c.pinned);

  const todayConversations = unpinned.filter((c) => {
    const d = new Date(c.updatedAt || c.createdAt).getTime();
    return now - d < oneDay;
  });

  const yesterdayConversations = unpinned.filter((c) => {
    const d = new Date(c.updatedAt || c.createdAt).getTime();
    const diff = now - d;
    return diff >= oneDay && diff < 2 * oneDay;
  });

  const previous7DaysConversations = unpinned.filter((c) => {
    const d = new Date(c.updatedAt || c.createdAt).getTime();
    const diff = now - d;
    return diff >= 2 * oneDay && diff < sevenDays;
  });

  const olderConversations = unpinned.filter((c) => {
    const d = new Date(c.updatedAt || c.createdAt).getTime();
    return now - d >= sevenDays;
  });

  const handleStartRename = (conv: ConversationSummary, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingId(conv.id);
    setEditTitleBuffer(conv.title);
  };

  const handleSaveRename = (id: string, e: React.MouseEvent | React.FormEvent) => {
    e.stopPropagation();
    e.preventDefault();
    if (editTitleBuffer.trim()) {
      onRenameConversation(id, editTitleBuffer.trim());
      setEditingId(null);
    }
  };

  const handleStartFolderEdit = (conv: ConversationSummary, e: React.MouseEvent) => {
    e.stopPropagation();
    setFolderEditId(conv.id);
    setFolderBuffer(conv.folder || '');
  };

  const handleSaveFolder = (id: string, e: React.MouseEvent | React.FormEvent) => {
    e.stopPropagation();
    e.preventDefault();
    if (onMoveToFolder) {
      onMoveToFolder(id, folderBuffer.trim() || null);
    }
    setFolderEditId(null);
  };

  const userInitials = (userProfile.name || 'TB')
    .split(' ')
    .map((n) => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const renderChatItem = (conv: ConversationSummary) => {
    const isActive = conv.id === activeId;
    const isEditing = editingId === conv.id;
    const isEditingFolder = folderEditId === conv.id;

    if (isEditingFolder) {
      return (
        <form
          key={conv.id}
          onSubmit={(e) => handleSaveFolder(conv.id, e)}
          className="flex items-center gap-1.5 px-3 py-2"
          onClick={(e) => e.stopPropagation()}
        >
          <Folder className="w-3.5 h-3.5 shrink-0 text-slate-400" />
          <input
            type="text"
            value={folderBuffer}
            onChange={(e) => setFolderBuffer(e.target.value)}
            placeholder="Folder name"
            className="flex-1 bg-white dark:bg-[#1a1a1a] border border-slate-300 dark:border-white/15 rounded px-2 py-1 text-xs text-slate-900 dark:text-white focus:outline-none"
            autoFocus
          />
          <Tooltip content="Save folder" side="top">
            <button
              type="submit"
              className="p-1 text-slate-600 dark:text-[#8a8a8a] hover:text-slate-900 dark:hover:text-[#ededed]"
            >
              <Check className="w-3.5 h-3.5" />
            </button>
          </Tooltip>
          <Tooltip content="Cancel" side="top">
            <button
              type="button"
              onClick={() => setFolderEditId(null)}
              className="p-1 text-slate-400 hover:text-slate-600"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </Tooltip>
        </form>
      );
    }

    return (
      <div
        key={conv.id}
        onMouseEnter={() => setHoveredId(conv.id)}
        onMouseLeave={() => setHoveredId(null)}
        className={`group relative flex items-center justify-between px-3 py-2 rounded-xl text-xs cursor-pointer transition-all duration-150 select-none ${
          isActive
            ? 'font-medium'
            : 'text-slate-600 dark:text-[#b4b4b4] hover:bg-slate-200/50 dark:hover:bg-white/[0.04] hover:text-slate-900 dark:hover:text-[#ececec]'
        }`}
        style={
          isActive
            ? {
                background: 'var(--accent-subtle)',
                color: 'var(--text-primary)',
                boxShadow: 'inset 2px 0 0 var(--accent)',
              }
            : undefined
        }
        onClick={() => onSelectConversation(conv.id)}
      >
        {isEditing ? (
          <form
            onSubmit={(e) => handleSaveRename(conv.id, e)}
            className="flex items-center gap-1.5 w-full pr-1"
            onClick={(e) => e.stopPropagation()}
          >
            <input
              type="text"
              value={editTitleBuffer}
              onChange={(e) => setEditTitleBuffer(e.target.value)}
              className="flex-1 bg-white dark:bg-[#2f2f2f] border border-slate-300 dark:border-white/20 rounded px-2 py-0.5 text-xs text-slate-900 dark:text-white focus:outline-none"
              autoFocus
            />
            <Tooltip content="Save title" side="top">
              <button
                type="submit"
                className="p-1 text-slate-600 dark:text-[#8a8a8a] hover:text-slate-900 dark:hover:text-[#ededed]"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
            </Tooltip>
            <Tooltip content="Cancel" side="top">
              <button
                type="button"
                onClick={() => setEditingId(null)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </Tooltip>
          </form>
        ) : (
          <>
            <div className="flex items-center gap-2.5 min-w-0 pr-4">
              <MessageSquare className="w-3.5 h-3.5 shrink-0 text-slate-400" />
              <span className="truncate">{conv.title || 'New Chat'}</span>
            </div>

            {(hoveredId === conv.id || isActive) && (
              <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                <Tooltip content={conv.pinned ? 'Unpin chat' : 'Pin chat'} side="top">
                  <button
                    onClick={() => onTogglePinConversation(conv.id, Boolean(conv.pinned))}
                    className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-white transition-colors"
                  >
                    {conv.pinned ? <PinOff className="w-3 h-3 text-slate-700 dark:text-[#ededed]" /> : <Pin className="w-3 h-3" />}
                  </button>
                </Tooltip>

                <Tooltip content="Rename chat" side="top">
                  <button
                    onClick={(e) => handleStartRename(conv, e)}
                    className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-white transition-colors"
                  >
                    <Edit2 className="w-3 h-3" />
                  </button>
                </Tooltip>

                {onMoveToFolder && (
                  <Tooltip content="Move to folder" side="top">
                    <button
                      onClick={(e) => handleStartFolderEdit(conv, e)}
                      className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-white transition-colors"
                    >
                      <Folder className="w-3 h-3" />
                    </button>
                  </Tooltip>
                )}

                <Tooltip content="Delete chat" side="top">
                  <button
                    onClick={() => onDeleteConversation(conv.id)}
                    className="p-1 rounded text-slate-400 hover:text-rose-500 transition-colors"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </Tooltip>
              </div>
            )}
          </>
        )}
      </div>
    );
  };

  const renderSection = (title: string, list: ConversationSummary[]) => {
    if (list.length === 0) return null;
    return (
      <div className="space-y-1">
        <span className="px-3 text-[11px] font-medium text-slate-400 dark:text-[#8e8e8e] block pt-2 pb-0.5">
          {title}
        </span>
        <div className="space-y-0.5">{list.map(renderChatItem)}</div>
      </div>
    );
  };

  const sidebarContent = (
    <div
      className="flex flex-col h-full w-64 p-3 select-none border-r"
      style={{
        background: 'var(--bg-sidebar)',
        color: 'var(--text-primary)',
        borderColor: 'var(--border-color)',
      }}
    >
      {/* Top Header */}
      <div className="flex items-center justify-between pb-2 mb-1">
        <div className="flex items-center gap-2">
          <Logo size="sm" className="text-slate-900 dark:text-[#ededed]" />
          <span className="font-semibold text-sm tracking-tight text-slate-900 dark:text-[#ededed]">
            Aether
          </span>
        </div>

        <div className="flex items-center gap-1">
          <Tooltip content="New chat" side="bottom">
            <button
              onClick={onNewChat}
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-[#b4b4b4] dark:hover:text-white hover:bg-slate-200 dark:hover:bg-[#212121] transition-colors"
            >
              <SquarePen className="w-4 h-4" />
            </button>
          </Tooltip>

          <Tooltip content="Close sidebar" side="bottom">
            <button
              onClick={() => setIsOpen(false)}
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-[#b4b4b4] dark:hover:text-white hover:bg-slate-200 dark:hover:bg-[#212121] transition-colors"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          </Tooltip>
        </div>
      </div>

      {/* Search Input */}
      <div className="relative my-2">
        <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search chats..."
          className="w-full bg-white dark:bg-[#212121] border border-slate-200 dark:border-white/5 rounded-xl pl-9 pr-7 py-1.5 text-xs text-slate-900 dark:text-[#ececec] placeholder-slate-400 focus:outline-none focus:border-slate-400 dark:focus:border-white/20 transition-all"
        />
        {searchQuery && (
          <Tooltip content="Clear search" side="left">
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-2 top-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </Tooltip>
        )}
      </div>

      {/* Folder Filter */}
      {folders.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto py-1.5 -mx-1 px-1">
          <button
            onClick={() => setActiveFolder(null)}
            className={`shrink-0 px-2.5 py-1 rounded-lg text-[11px] transition-colors ${
              activeFolder === null
                ? 'bg-slate-200 dark:bg-white/[0.1] text-slate-900 dark:text-[#ededed] font-medium'
                : 'text-slate-500 dark:text-[#8a8a8a] hover:bg-slate-200/60 dark:hover:bg-white/[0.05]'
            }`}
          >
            All
          </button>
          {folders.map((folder) => (
            <button
              key={folder}
              onClick={() => setActiveFolder(folder)}
              className={`shrink-0 flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] transition-colors ${
                activeFolder === folder
                  ? 'bg-slate-200 dark:bg-white/[0.1] text-slate-900 dark:text-[#ededed] font-medium'
                  : 'text-slate-500 dark:text-[#8a8a8a] hover:bg-slate-200/60 dark:hover:bg-white/[0.05]'
              }`}
            >
              <Folder className="w-3 h-3" />
              {folder}
            </button>
          ))}
        </div>
      )}

      {/* Chronological Chat List */}
      <div className="flex-1 overflow-y-auto space-y-2 pr-1 py-1">
        {pinnedConversations.length > 0 && renderSection('Pinned', pinnedConversations)}
        {todayConversations.length > 0 && renderSection('Today', todayConversations)}
        {yesterdayConversations.length > 0 && renderSection('Yesterday', yesterdayConversations)}
        {previous7DaysConversations.length > 0 && renderSection('Previous 7 Days', previous7DaysConversations)}
        {olderConversations.length > 0 && renderSection('Older', olderConversations)}

        {visibleConversations.length === 0 && (
          <div className="p-4 text-center text-xs text-slate-400 dark:text-[#8e8e8e] font-light">
            No conversations yet
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="pt-2 border-t border-slate-200 dark:border-white/5 space-y-1">
        <Tooltip content="Manage your plan and usage" side="top" className="w-full">
          <Link
            href="/billing"
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-slate-600 dark:text-[#b4b4b4] hover:bg-slate-200/60 dark:hover:bg-[#212121] transition-all"
          >
            <CreditCard className="w-4 h-4 text-slate-500 dark:text-[#8a8a8a]" />
            <span>Billing</span>
          </Link>
        </Tooltip>

        <Tooltip content="Check API latency & model failover" side="top" className="w-full">
          <button
            onClick={onOpenDiagnostics}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-slate-600 dark:text-[#b4b4b4] hover:bg-slate-200/60 dark:hover:bg-[#212121] transition-all"
          >
            <Activity className="w-4 h-4 text-slate-500 dark:text-[#8a8a8a]" />
            <span>Diagnostics</span>
          </button>
        </Tooltip>

        <div className="flex items-center justify-between px-2 py-1.5">
          <Tooltip content="Account & Settings" side="top" className="flex-1 min-w-0">
            <button
              onClick={onOpenAuthModal}
              className="w-full flex items-center gap-2.5 px-1 py-1 rounded-xl hover:bg-slate-200/60 dark:hover:bg-[#212121] transition-all text-left min-w-0"
            >
              <div className="w-8 h-8 rounded-full bg-[#111111] dark:bg-[#ededed] text-white dark:text-[#0a0a0a] flex items-center justify-center font-bold text-xs shrink-0">
                {userInitials}
              </div>
              <div className="min-w-0 leading-tight">
                <span className="text-xs font-semibold text-slate-900 dark:text-[#ececec] block truncate">
                  {userProfile.name || 'T.boy'}
                </span>
                <span className="text-[10px] text-slate-400 dark:text-[#8e8e8e] block capitalize">
                  {userProfile.plan || 'Free'} plan
                </span>
              </div>
            </button>
          </Tooltip>
          <ThemeToggle />
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar with smooth slide animation */}
      <div
        className={`hidden md:block transition-all duration-200 ease-in-out shrink-0 overflow-hidden ${
          isOpen ? 'w-64' : 'w-0'
        }`}
      >
        {sidebarContent}
      </div>

      {/* Mobile Drawer */}
      {isOpen && (
        <div className="md:hidden fixed inset-0 z-40 flex">
          <div className="fixed inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setIsOpen(false)} />
          <div className="relative z-50">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}
