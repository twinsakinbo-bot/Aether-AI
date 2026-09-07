'use client';

import React from 'react';
import { X, Download, FileText, Code2, FileCode } from 'lucide-react';
import { MessageItem } from './MessageList';
import { Tooltip } from '../ui/Tooltip';

interface ExportChatModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  messages: MessageItem[];
}

export function ExportChatModal({ isOpen, onClose, title, messages }: ExportChatModalProps) {
  if (!isOpen) return null;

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
            <Download className="w-5 h-5 text-cyan-500" />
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
            className="w-full flex items-center justify-between p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-cyan-500/50 bg-slate-50 dark:bg-slate-950 text-left transition-all"
          >
            <div className="flex items-center gap-3">
              <FileText className="w-5 h-5 text-cyan-500" />
              <div>
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 block">Markdown (.md)</span>
                <span className="text-xs text-slate-500">Best for docs, GitHub, and Notion</span>
              </div>
            </div>
            <Download className="w-4 h-4 text-slate-400" />
          </button>

          <button
            onClick={handleExportJSON}
            className="w-full flex items-center justify-between p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-cyan-500/50 bg-slate-50 dark:bg-slate-950 text-left transition-all"
          >
            <div className="flex items-center gap-3">
              <Code2 className="w-5 h-5 text-cyan-500" />
              <div>
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 block">JSON (.json)</span>
                <span className="text-xs text-slate-500">Structured data with message metadata</span>
              </div>
            </div>
            <Download className="w-4 h-4 text-slate-400" />
          </button>

          <button
            onClick={handleExportText}
            className="w-full flex items-center justify-between p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-cyan-500/50 bg-slate-50 dark:bg-slate-950 text-left transition-all"
          >
            <div className="flex items-center gap-3">
              <FileCode className="w-5 h-5 text-cyan-500" />
              <div>
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 block">Plain Text (.txt)</span>
                <span className="text-xs text-slate-500">Simple unformatted transcript</span>
              </div>
            </div>
            <Download className="w-4 h-4 text-slate-400" />
          </button>
        </div>
      </div>
    </div>
  );
}
