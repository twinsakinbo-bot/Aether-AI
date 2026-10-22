import Link from 'next/link';
import { ArrowRight, BookOpen, Terminal } from 'lucide-react';
import { CodeBlock } from '@/components/dashboard/CodeBlock';

/**
 * The copy-and-run example.
 *
 * The host comes from `NEXT_PUBLIC_SITE_URL` so the snippet points at the
 * deployment the user is actually looking at.
 */
export function QuickStart() {
  const host = process.env.NEXT_PUBLIC_SITE_URL || 'https://obasi-ai.vercel.app';

  const curl = [
    `curl ${host}/api/v1/chat/completions \\`,
    `  -H "Authorization: Bearer aether_live_..." \\`,
    `  -H "Content-Type: application/json" \\`,
    `  -d '{"model":"aether-llama-3-3-70b","messages":[{"role":"user","content":"Hello"}]}'`,
  ].join('\n');

  return (
    <section
      className="aether-card p-5 sm:p-6 flex flex-col"
      style={{ background: 'var(--bg-surface)' }}
      aria-labelledby="quick-start-heading"
    >
      <div className="flex items-center gap-2 mb-1">
        <Terminal className="w-4 h-4" style={{ color: 'var(--accent)' }} aria-hidden="true" />
        <h2 id="quick-start-heading" className="font-display text-[15px] font-semibold">
          Quick start
        </h2>
      </div>
      <p className="text-sm leading-relaxed mb-4" style={{ color: 'var(--text-secondary)' }}>
        Replace the key with one from your API keys page. The request format is OpenAI's, so any
        OpenAI client works once you change the base URL and the key.
      </p>

      <CodeBlock code={curl} label="cURL" />

      <div className="flex flex-wrap gap-3 mt-4">
        <Link
          href="/dashboard/api-keys"
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium transition-all hover:brightness-110"
          style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
        >
          Create an API key
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </Link>
        <Link
          href="/docs"
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-medium transition-all hover:brightness-110"
          style={{ borderColor: 'var(--border-color)', color: 'var(--text-primary)' }}
        >
          <BookOpen className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
          Read the docs
        </Link>
      </div>
    </section>
  );
}
