'use client';

import React, { useState, useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import hljs from 'highlight.js';
import { Check, Copy, Code2 } from 'lucide-react';
import { Tooltip } from '../ui/Tooltip';
import 'katex/dist/katex.min.css';
import 'highlight.js/styles/github-dark.css';

interface MarkdownRendererProps {
  content: string;
  onOpenCanvas?: (code: string, language: string) => void;
}

// Recursively extract pure text from React children or AST nodes
function extractText(node: React.ReactNode): string {
  if (typeof node === 'string') return node;
  if (typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractText).join('');
  if (React.isValidElement(node) && node.props) {
    /* eslint-disable @typescript-eslint/no-explicit-any */
    const children = (node.props as any).children;
    if (children) return extractText(children);
  }
  return '';
}

function CodeBlock({
  language,
  code,
  onOpenCanvas,
}: {
  language: string;
  code: string;
  onOpenCanvas?: (code: string, language: string) => void;
}) {
  const [copied, setCopied] = useState(false);

  const cleanCode = useMemo(() => {
    return (code || '').replace(/\r\n/g, '\n').trimEnd();
  }, [code]);

  const highlightedCode = useMemo(() => {
    if (!cleanCode) return '';
    try {
      if (language && hljs.getLanguage(language)) {
        return hljs.highlight(cleanCode, { language, ignoreIllegals: true }).value;
      }
      return hljs.highlightAuto(cleanCode).value;
    } catch {
      return '';
    }
  }, [cleanCode, language]);

  const handleCopy = () => {
    navigator.clipboard.writeText(cleanCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="my-4 rounded-xl overflow-hidden border border-slate-200 dark:border-white/10 bg-[#0d1117] shadow-md">
      <div className="flex items-center justify-between px-4 py-2 bg-[#161b22] border-b border-white/5 text-xs text-slate-400 font-mono">
        <span className="uppercase font-semibold tracking-wider text-slate-300">
          {language || 'text'}
        </span>
        <div className="flex items-center gap-2">
          {onOpenCanvas && (
            <Tooltip content="Open in Canvas split editor" side="top">
              <button
                onClick={() => onOpenCanvas(cleanCode, language)}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-md hover:bg-white/10 text-slate-300 hover:text-white transition-colors"
              >
                <Code2 className="w-3.5 h-3.5 text-slate-400" />
                <span>Canvas</span>
              </button>
            </Tooltip>
          )}

          <Tooltip content={copied ? 'Copied to clipboard' : 'Copy code'} side="top">
            <button
              onClick={handleCopy}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-md hover:bg-white/10 text-slate-300 hover:text-white transition-colors"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-emerald-400">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy</span>
                </>
              )}
            </button>
          </Tooltip>
        </div>
      </div>
      <div className="p-4 overflow-x-auto text-sm font-mono text-slate-100">
        <pre className="!bg-transparent !p-0 !m-0">
          {highlightedCode ? (
            <code
              className={`hljs ${language ? `language-${language}` : ''}`}
              dangerouslySetInnerHTML={{ __html: highlightedCode }}
            />
          ) : (
            <code>{cleanCode}</code>
          )}
        </pre>
      </div>
    </div>
  );
}

export function MarkdownRenderer({ content, onOpenCanvas }: MarkdownRendererProps) {
  return (
    <div className="prose prose-invert max-w-none prose-p:leading-relaxed prose-pre:p-0 prose-pre:bg-transparent">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={{
          code({ className, children, ...props }) {
            const match = /language-(\w+)/.exec(className || '');
            const rawText = extractText(children);
            const isInline = !match && !rawText.includes('\n');

            if (isInline) {
              return (
                <code
                  className="px-1.5 py-0.5 rounded text-xs font-mono bg-slate-200 dark:bg-white/10 text-slate-700 dark:text-[#ededed]"
                  {...props}
                >
                  {rawText || children}
                </code>
              );
            }

            return (
              <CodeBlock
                language={match ? match[1] : ''}
                code={rawText}
                onOpenCanvas={onOpenCanvas}
              />
            );
          },
          table({ children }) {
            return (
              <div className="overflow-x-auto my-4 rounded-xl border border-slate-200 dark:border-white/10">
                <table className="min-w-full divide-y divide-slate-200 dark:divide-white/10 text-sm">
                  {children}
                </table>
              </div>
            );
          },
          th({ children }) {
            return (
              <th className="px-4 py-2 bg-slate-100 dark:bg-white/5 text-left font-semibold text-slate-800 dark:text-slate-200">
                {children}
              </th>
            );
          },
          td({ children }) {
            return (
              <td className="px-4 py-2 border-t border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300">
                {children}
              </td>
            );
          },
          a({ href, children }) {
            return (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="text-slate-700 dark:text-[#ededed] hover:underline"
              >
                {children}
              </a>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
