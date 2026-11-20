'use client';

import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import rehypeHighlight from 'rehype-highlight';
import { Copy, Check } from 'lucide-react';
import 'katex/dist/katex.min.css';
import 'highlight.js/styles/github-dark.css';

interface MarkdownProps {
  content: string;
  streaming?: boolean;
  dir?: 'auto' | 'ltr' | 'rtl';
}

function extractText(node: React.ReactNode): string {
  if (typeof node === 'string') return node;
  if (typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractText).join('');
  if (React.isValidElement(node) && (node.props as { children?: React.ReactNode })?.children) {
    return extractText((node.props as { children?: React.ReactNode }).children);
  }
  return '';
}

function CodeBlock({
  language,
  children,
  ...props
}: {
  language?: string;
  children: React.ReactNode;
  [key: string]: unknown;
}) {
  const [copied, setCopied] = useState(false);

  const onCopy = () => {
    const text = extractText(children).replace(/\n$/, '');
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="relative my-3 rounded-xl border border-[var(--border-color)] bg-[#0d1117] text-[#c9d1d9] overflow-hidden font-mono text-xs">
      <div className="flex items-center justify-between px-3.5 py-1.5 bg-[#161b22] border-b border-[#30363d] text-[#8b949e] text-[11px] select-none">
        <span className="font-medium font-mono">{language || 'code'}</span>
        <button
          type="button"
          onClick={onCopy}
          className="inline-flex items-center gap-1.5 py-0.5 px-2 rounded-md hover:bg-[#21262d] hover:text-[#c9d1d9] transition-colors"
          title="Copy code"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-400" strokeWidth={1.5} />
              <span className="text-emerald-400 font-sans">Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span className="font-sans">Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="p-3.5 overflow-x-auto text-xs leading-relaxed whitespace-pre m-0">
        <code className={language ? `language-${language} hljs` : 'hljs'} {...props}>
          {children}
        </code>
      </pre>
    </div>
  );
}

export function Markdown({ content, streaming = false, dir = 'auto' }: MarkdownProps) {
  if (!content && streaming) {
    return (
      <span
        className="inline-block w-1.5 h-4 align-text-bottom opacity-80"
        style={{ background: 'var(--accent)' }}
        aria-hidden="true"
      />
    );
  }

  return (
    <div className="md-body text-sm leading-relaxed" style={{ color: 'var(--text-primary)' }} dir={dir}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeHighlight, rehypeKatex]}
        components={{
          pre({ children }) {
            return <div className="md-pre-wrap">{children}</div>;
          },
          code({ node: _node, className, children, ...props }) {
            void _node;
            const match = /language-(\w+)/.exec(className || '');
            const isBlock = Boolean(match) || (Boolean(className) && className!.includes('hljs'));
            if (!isBlock) {
              return (
                <code className="md-code-inline" {...props}>
                  {children}
                </code>
              );
            }
            return (
              <CodeBlock language={match ? match[1] : ''} {...props}>
                {children}
              </CodeBlock>
            );
          },
          a({ children, href }) {
            return (
              <a href={href} target="_blank" rel="noreferrer" className="md-link">
                {children}
              </a>
            );
          },
          table({ children }) {
            return (
              <div className="md-table-wrap">
                <table className="md-table">{children}</table>
              </div>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
      {streaming && (
        <span
          className="inline-block w-1.5 h-4 ml-1 align-text-bottom opacity-80"
          style={{ background: 'var(--accent)' }}
          aria-hidden="true"
        />
      )}
    </div>
  );
}
