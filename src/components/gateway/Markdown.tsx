'use client';

import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import rehypeHighlight from 'rehype-highlight';

/**
 * Renders a model's answer.
 *
 * A model does not write plain text. It writes markdown, with headings, lists,
 * tables and code blocks, and the playground should show it that way instead
 * of as one long monospaced paragraph fetched with pre-wrap.
 */

interface MarkdownProps {
  content: string;
  dir?: 'auto' | 'ltr' | 'rtl';
}

export function Markdown({ content, dir = 'auto' }: MarkdownProps) {
  return (
    <div className="md-body text-sm leading-relaxed" style={{ color: 'var(--text-primary)' }} dir={dir}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeHighlight, rehypeKatex]}
        components={{
          // A code block gets a heading with the language on it, so the
          // purpose of the block is clear and the copy affordance is where a
          // reader expects it.
          pre({ children }) {
            return <pre className="md-pre">{children}</pre>;
          },
          code({ className, children, ...props }) {
            const isBlock = /language-/.test(className || '');
            if (!isBlock) {
              return (
                <code className="md-code-inline" {...props}>
                  {children}
                </code>
              );
            }
            return (
              <code className={className} {...props}>
                {children}
              </code>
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
    </div>
  );
}