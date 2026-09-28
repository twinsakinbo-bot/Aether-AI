'use client';

import React, { useState } from 'react';
import { X, Copy, Check, Download, Code2, WrapText } from 'lucide-react';
import { Tooltip } from '../ui/Tooltip';

interface CanvasViewerProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  language: string;
  code: string;
  onCodeChange?: (updatedCode: string) => void;
}

export function CanvasViewer({
  isOpen,
  onClose,
  title,
  language,
  code: initialCode,
  onCodeChange,
}: CanvasViewerProps) {
  const [code, setCode] = useState(initialCode);
  const [copied, setCopied] = useState(false);
  const [wrapLines, setWrapLines] = useState(true);

  // Sync if initialCode changes
  React.useEffect(() => {
    setCode(initialCode);
  }, [initialCode]);

  if (!isOpen) return null;

  const handleCopy = () => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    const ext =
      language === 'typescript'
        ? 'ts'
        : language === 'javascript'
        ? 'js'
        : language === 'python'
        ? 'py'
        : language === 'html'
        ? 'html'
        : language === 'css'
        ? 'css'
        : language === 'json'
        ? 'json'
        : 'txt';
    const filename = `${(title || 'canvas_code').toLowerCase().replace(/\s+/g, '_')}.${ext}`;
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setCode(val);
    if (onCodeChange) onCodeChange(val);
  };

  const lineCount = code.split('\n').length;
  const charCount = code.length;

  return (
    <div className="w-full md:w-[480px] lg:w-[560px] h-full flex flex-col bg-[#1e1e1e] border-l border-slate-200 dark:border-white/10 select-none shadow-2xl z-20 shrink-0 animate-in slide-in-from-right duration-200">
      {/* Canvas Top Bar */}
      <div className="h-12 px-4 flex items-center justify-between border-b border-white/5 bg-[#252526] text-[#cccccc]">
        <div className="flex items-center gap-2 min-w-0">
          <div className="p-1 rounded bg-slate-200/60 dark:bg-white/[0.08] text-slate-600 dark:text-[#8a8a8a]">
            <Code2 className="w-4 h-4" />
          </div>
          <span className="font-semibold text-xs text-white truncate max-w-[180px]">
            {title || 'Canvas Code Editor'}
          </span>
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 uppercase font-mono text-slate-400">
            {language || 'code'}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <Tooltip content="Toggle word wrap" side="bottom">
            <button
              onClick={() => setWrapLines(!wrapLines)}
              className={`p-1.5 rounded hover:bg-white/10 text-slate-400 hover:text-white transition-colors ${
                wrapLines ? 'text-slate-700 dark:text-[#ededed]' : ''
              }`}
            >
              <WrapText className="w-4 h-4" />
            </button>
          </Tooltip>

          <Tooltip content="Download code file" side="bottom">
            <button
              onClick={handleDownload}
              className="p-1.5 rounded hover:bg-white/10 text-slate-400 hover:text-white transition-colors"
            >
              <Download className="w-4 h-4" />
            </button>
          </Tooltip>

          <Tooltip content={copied ? 'Copied to clipboard' : 'Copy code'} side="bottom">
            <button
              onClick={handleCopy}
              className="flex items-center gap-1 px-2 py-1 rounded hover:bg-white/10 text-slate-400 hover:text-white transition-colors text-xs"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </Tooltip>

          <Tooltip content="Close Canvas" side="bottom">
            <button
              onClick={onClose}
              className="p-1.5 rounded hover:bg-white/10 text-slate-400 hover:text-white transition-colors ml-1"
            >
              <X className="w-4 h-4" />
            </button>
          </Tooltip>
        </div>
      </div>

      {/* Editor Canvas Area */}
      <div className="flex-1 flex overflow-hidden relative font-mono text-xs">
        {/* Line Numbers */}
        <div className="w-10 bg-[#1e1e1e] text-slate-600 select-none py-3 text-right pr-2 shrink-0 border-r border-white/5 overflow-hidden">
          {Array.from({ length: Math.min(lineCount, 500) }).map((_, i) => (
            <div key={i} className="leading-relaxed text-[11px]">
              {i + 1}
            </div>
          ))}
        </div>

        {/* Editable Code Content */}
        <textarea
          value={code}
          onChange={handleTextChange}
          spellCheck={false}
          className={`flex-1 bg-[#1e1e1e] text-[#d4d4d4] p-3 focus:outline-none resize-none leading-relaxed font-mono ${
            wrapLines ? 'whitespace-pre-wrap' : 'whitespace-pre overflow-x-auto'
          }`}
        />
      </div>

      {/* Canvas Status Footer */}
      <div className="h-7 px-3 flex items-center justify-between border-t border-white/5 bg-[#007acc] text-white text-[11px] font-mono">
        <div className="flex items-center gap-3">
          <span>{lineCount} lines</span>
          <span>{charCount} characters</span>
        </div>
        <span>UTF-8</span>
      </div>
    </div>
  );
}
