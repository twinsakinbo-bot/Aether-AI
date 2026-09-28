'use client';

import React, { useState } from 'react';
import { X, Download, FileText, Code2, FileCode, Link2, Check } from 'lucide-react';
import { MessageItem } from './MessageList';
import { Tooltip } from '../ui/Tooltip';

interface ExportChatModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  messages: MessageItem[];
  conversationId?: string | null;
}

export function ExportChatModal({
  isOpen,
  onClose,
  title,
  messages,
  conversationId,
}: ExportChatModalProps) {
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const handleCreateShareLink = async () => {
    if (!conversationId) return;
    setSharing(true);
    try {
      const res = await fetch(`/api/conversations/${conversationId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isPublic: true }),
      });
      const json = await res.json();
      const shareId = json?.conversation?.shareId;
      if (shareId) {
        setShareUrl(`${window.location.origin}/share/${shareId}`);
      }
    } catch {
      // Ignore
    } finally {
      setSharing(false);
    }
  };

  const handleCopyShare = () => {
    if (!shareUrl) return;
    navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const downloadFile = (filename: string, content: string, type: string) => {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    onClose();
  };

  const handleExportMarkdown = () => {
    let md = `# ${title || 'Aether AI Conversation'}\n\n`;
    messages.forEach((msg) => {
      const roleName = msg.role === 'user' ? 'User' : 'Aether AI';
      md += `### ${roleName}\n${msg.content}\n\n---\n\n`;
    });
    const filename = `${(title || 'conversation').toLowerCase().replace(/[^a-z0-9]/g, '_')}.md`;
    downloadFile(filename, md, 'text/markdown');
  };

  const handleExportJSON = () => {
    const jsonStr = JSON.stringify({ title, messages }, null, 2);
    const filename = `${(title || 'conversation').toLowerCase().replace(/[^a-z0-9]/g, '_')}.json`;
    downloadFile(filename, jsonStr, 'application/json');
  };

  const handleExportText = () => {
    let txt = `======================================\n${title || 'Aether AI Conversation'}\n======================================\n\n`;
    messages.forEach((msg) => {
      const roleName = msg.role === 'user' ? 'USER' : 'AETHER AI';
      txt += `[${roleName}]\n${msg.content}\n\n--------------------------------------\n\n`;
    });
    const filename = `${(title || 'conversation').toLowerCase().replace(/[^a-z0-9]/g, '_')}.txt`;
    downloadFile(filename, txt, 'text/plain');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-6">
        <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Download className="w-5 h-5 text-slate-500 dark:text-[#8a8a8a]" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">Export Conversation</h2>
          </div>
          <Tooltip content="Close" side="left">
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </Tooltip>
        </div>

        <div className="py-4 space-y-3">
          <button
            onClick={handleExportMarkdown}
            className="w-full flex items-center justify-between p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-white/25 bg-slate-50 dark:bg-slate-950 text-left transition-all"
          >
            <div className="flex items-center gap-3">
              <FileText className="w-5 h-5 text-slate-500 dark:text-[#8a8a8a]" />
              <div>
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 block">Markdown (.md)</span>
                <span className="text-xs text-slate-500">Best for docs, GitHub, and Notion</span>
              </div>
            </div>
            <Download className="w-4 h-4 text-slate-400" />
          </button>

          <button
            onClick={handleExportJSON}
            className="w-full flex items-center justify-between p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-white/25 bg-slate-50 dark:bg-slate-950 text-left transition-all"
          >
            <div className="flex items-center gap-3">
              <Code2 className="w-5 h-5 text-slate-500 dark:text-[#8a8a8a]" />
              <div>
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 block">JSON (.json)</span>
                <span className="text-xs text-slate-500">Structured data with message metadata</span>
              </div>
            </div>
            <Download className="w-4 h-4 text-slate-400" />
          </button>

          <button
            onClick={handleExportText}
            className="w-full flex items-center justify-between p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-white/25 bg-slate-50 dark:bg-slate-950 text-left transition-all"
          >
            <div className="flex items-center gap-3">
              <FileCode className="w-5 h-5 text-slate-500 dark:text-[#8a8a8a]" />
              <div>
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 block">Plain Text (.txt)</span>
                <span className="text-xs text-slate-500">Simple unformatted transcript</span>
              </div>
            </div>
            <Download className="w-4 h-4 text-slate-400" />
          </button>
        </div>

        {conversationId && (
          <div className="pt-4 mt-1 border-t border-slate-200 dark:border-slate-800">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Share link
            </span>
            {shareUrl ? (
              <div className="mt-2 flex items-center gap-2">
                <input
                  readOnly
                  value={shareUrl}
                  className="flex-1 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-700 dark:text-slate-200 focus:outline-none"
                />
                <button
                  onClick={handleCopyShare}
                  className="px-3 py-2 rounded-lg bg-[#111111] dark:bg-[#ededed] text-white dark:text-[#0a0a0a] text-xs font-medium hover:opacity-90 transition-opacity"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : 'Copy'}
                </button>
              </div>
            ) : (
              <button
                onClick={handleCreateShareLink}
                disabled={sharing}
                className="mt-2 w-full flex items-center justify-between p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-white/25 bg-slate-50 dark:bg-slate-950 text-left transition-all"
              >
                <div className="flex items-center gap-3">
                  <Link2 className="w-5 h-5 text-slate-500 dark:text-[#8a8a8a]" />
                  <div>
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 block">
                      Create public link
                    </span>
                    <span className="text-xs text-slate-500">
                      {sharing ? 'Generating...' : 'Anyone with the link can view'}
                    </span>
                  </div>
                </div>
                <Link2 className="w-4 h-4 text-slate-400" />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
