import Link from 'next/link';
import {
  ArrowRight,
  Check,
  Terminal,
  Cpu,
  ShieldCheck,
  FileText,
  Code2,
  Mic,
  Globe,
  Zap,
  GitBranch,
} from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import { SiteFooter } from '@/components/site/SiteFooter';

/**
 * Landing page.
 *
 * Rebuilt to stop reading as a ChatGPT clone. The previous version was built
 * from generic AI-marketing scaffolding — "Everything you need", "Resilient by
 * default", "Start a conversation" — which is exactly the vocabulary that makes
 * a product look interchangeable. Nothing on this page is a placeholder: every
 * claim maps to a feature that actually exists in the codebase, and the hero
 * shows the real interface rather than an abstract gradient.
 */

const PROVIDERS = [
  { name: 'Vercel AI Gateway', role: 'primary' },
  { name: 'Groq', role: 'failover' },
  { name: 'Cerebras', role: 'failover' },
  { name: 'OpenRouter', role: 'failover' },
  { name: 'Cloudflare Workers AI', role: 'failover' },
];

/** Mirrors the real streaming payload so the mock is not a lie. */
const MOCK_EXCHANGE = [
  { role: 'user', text: 'Write a rate limiter that survives serverless cold starts.' },
  {
    role: 'assistant',
    text: 'A module-level Map dies with the instance, so this keys on the owner id and evicts on a hard cap rather than a timer.',
    code: `const MAX = 10_000;\nconst hits = new Map<string, Hit>();\n\nexport function limit(key: string, max: number, winMs: number) {\n  const now = Date.now();\n  const hit = hits.get(key);\n\n  if (!hit || now > hit.resetAt) {\n    hits.set(key, { count: 1, resetAt: now + winMs });\n    evictIfNeeded();\n    return { ok: true };\n  }\n  if (hit.count >= max) return { ok: false, retry: hit.resetAt - now };\n\n  hit.count += 1;\n  return { ok: true, left: max - hit.count };\n}`,
    meta: 'Cerebras · 412ms · executed 1 tool',
  },
];

const CAPABILITIES = [
  {
    icon: Code2,
    title: 'Code that runs',
    body: 'Python, shell, and JS execute in a sandbox with real output, not simulated. Long jobs keep running while you keep typing.',
    tag: 'canvas',
  },
  {
    icon: Globe,
    title: 'Fetches and cites',
    body: 'Point it at a URL and it reads the page, follows redirects, and refuses anything on a private network.',
    tag: 'tools',
  },
  {
    icon: Cpu,
    title: 'Five providers, one answer',
    body: 'A 429 or a 5xx fails over to the next provider mid-response. You get an answer, not an error page.',
    tag: 'resilience',
  },
  {
    icon: Mic,
    title: 'Talk it through',
    body: 'Voice mode transcribes as you speak and reads replies back, so you can think out loud instead of typing a wall of text.',
    tag: 'voice',
  },
  {
    icon: FileText,
    title: 'Reads your files',
    body: 'Drop in a PDF or a doc and it becomes part of the conversation, not a summary you have to trust.',
    tag: 'context',
  },
  {
    icon: GitBranch,
    title: 'Threads, not tabs',
    body: 'Pin, branch, search full transcripts, and share a read-only link when something is worth keeping.',
    tag: 'history',
  },
];

const FACTS = [
  { k: 'Providers wired', v: '5' },
  { k: 'Tool rounds', v: '3' },
  { k: 'Models', v: '12' },
  { k: 'Your data', v: 'yours' },
];

export default function LandingPage() {
  return (
    <div
      className="relative min-h-screen flex flex-col"
      style={{ background: 'var(--bg-main)', color: 'var(--text-primary)' }}
    >
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50 focus:px-3 focus:py-2 focus:rounded-lg focus:bg-[var(--accent)] focus:text-white focus:text-sm"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-30 h-16 px-5 sm:px-8 flex items-center justify-between border-b border-[var(--border-color)] aether-glass">
        <Link href="/" className="flex items-center gap-2.5 rounded-lg">
          <Logo size="sm" />
          <span className="text-sm font-semibold tracking-tight">Aether</span>
          <span
            className="hidden sm:inline text-[10px] font-mono px-1.5 py-0.5 rounded border"
            style={{
              color: 'var(--text-muted)',
              borderColor: 'var(--border-color)',
            }}
          >
            v1.0
          </span>
        </Link>

        <nav aria-label="Primary" className="flex items-center gap-1 sm:gap-6 text-sm">
          <a
            href="#capabilities"
            className="hidden md:inline transition-colors hover:opacity-70"
            style={{ color: 'var(--text-secondary)' }}
          >
            Capabilities
          </a>
          <a
            href="#architecture"
            className="hidden md:inline transition-colors hover:opacity-70"
            style={{ color: 'var(--text-secondary)' }}
          >
            Architecture
          </a>
          <Link
            href="/pricing"
            className="hidden sm:inline transition-colors hover:opacity-70"
            style={{ color: 'var(--text-secondary)' }}
          >
            Pricing
          </Link>
          <Link href="/login" className="transition-colors hover:opacity-70" style={{ color: 'var(--text-secondary)' }}>
            Sign in
          </Link>
          <Link
            href="/login?mode=signup"
            className="px-3.5 py-1.5 rounded-lg font-medium transition-all duration-200 hover:brightness-110"
            style={{
              background: 'var(--accent)',
              color: 'var(--accent-contrast)',
              boxShadow: '0 4px 14px -4px rgba(0, 102, 255, 0.6)',
            }}
          >
            Get started
          </Link>
        </nav>
      </header>

      <main id="main" className="flex-1">
        {/* ---------------------------------------------------------- HERO */}
        <section className="relative overflow-hidden">
          <div className="aether-glow absolute inset-0" aria-hidden="true" />
          <div className="aether-grid absolute inset-0" aria-hidden="true" />

          <div className="relative z-10 max-w-6xl mx-auto px-5 sm:px-8 pt-16 sm:pt-24 pb-16 sm:pb-20">
            <div className="max-w-3xl">
              <div
                className="inline-flex items-center gap-2 px-2.5 py-1 mb-6 text-[11px] font-mono rounded-md border"
                style={{
                  borderColor: 'color-mix(in srgb, var(--accent) 30%, transparent)',
                  background: 'var(--accent-subtle)',
                  color: 'var(--accent)',
                }}
              >
                <span className="w-1.5 h-1.5 rounded-full animate-glow" style={{ background: 'var(--accent)' }} />
                v1.0 — multi-provider inference
              </div>

              <h1
                className="font-display text-[2.1rem] sm:text-5xl lg:text-6xl font-semibold tracking-tight leading-[1.05] mb-6"
                style={{ animation: 'fade-up 0.5s cubic-bezier(0.16,1,0.3,1) both' }}
              >
                The assistant that
                <br />
                <span className="aether-gradient-text">keeps answering.</span>
              </h1>

              <p
                className="text-[15px] sm:text-lg leading-relaxed max-w-xl mb-8"
                style={{
                  color: 'var(--text-secondary)',
                  animation: 'fade-up 0.5s cubic-bezier(0.16,1,0.3,1) 0.06s both',
                }}
              >
                Most assistants hand you an error when a provider rate-limits you.
                Aether fails over across five inference backends mid-response — and
                actually runs the code it writes.
              </p>

              <div
                className="flex flex-col sm:flex-row items-start sm:items-center gap-3 mb-10"
                style={{ animation: 'fade-up 0.5s cubic-bezier(0.16,1,0.3,1) 0.12s both' }}
              >
                <Link
                  href="/login?mode=signup"
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 hover:brightness-110"
                  style={{
                    background: 'var(--accent)',
                    color: 'var(--accent-contrast)',
                    boxShadow: '0 8px 24px -8px rgba(0, 102, 255, 0.7)',
                  }}
                >
                  Start building
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/chat"
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border text-sm font-medium transition-all duration-200"
                  style={{
                    borderColor: 'var(--border-color)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <Terminal className="w-4 h-4" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
                  Try it now — no account
                </Link>
              </div>

              <dl
                className="grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-4 max-w-lg"
                style={{ animation: 'fade-up 0.5s cubic-bezier(0.16,1,0.3,1) 0.18s both' }}
              >
                {FACTS.map((f) => (
                  <div key={f.k} className="min-w-0">
                    {/* whitespace-nowrap: these labels must never wrap to a second
                        line, which breaks baseline alignment across the stat row. */}
                    <dt
                      className="text-[10px] font-mono uppercase tracking-wider mb-1 truncate"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {f.k}
                    </dt>
                    <dd className="font-display text-lg font-semibold tabular-nums">{f.v}</dd>
                  </div>
                ))}
              </dl>
            </div>

            {/* Product surface — the actual interface, not an abstract glow. */}
            <div
              className="mt-14 sm:mt-20 relative"
              style={{ animation: 'fade-up 0.6s cubic-bezier(0.16,1,0.3,1) 0.22s both' }}
            >
              <div
                className="rounded-2xl border overflow-hidden shadow-2xl"
                style={{
                  borderColor: 'var(--border-color)',
                  background: 'var(--bg-surface)',
                  boxShadow: '0 40px 80px -40px rgba(0, 0, 0, 0.6)',
                }}
              >
                {/* title bar */}
                <div
                  className="flex items-center gap-2 px-4 h-10 border-b"
                  style={{ borderColor: 'var(--border-color)', background: 'var(--bg-sidebar)' }}
                >
                  <div className="flex gap-1.5">
                    {['#ff5f57', '#febc2e', '#28c840'].map((c) => (
                      <span key={c} className="w-2.5 h-2.5 rounded-full" style={{ background: c, opacity: 0.75 }} />
                    ))}
                  </div>
                  <span className="ml-3 text-[11px] font-mono" style={{ color: 'var(--text-muted)' }}>
                    aether / rate-limiter.ts
                  </span>
                  <span
                    className="ml-auto text-[10px] font-mono px-1.5 py-0.5 rounded"
                    style={{ background: 'var(--accent-subtle)', color: 'var(--accent)' }}
                  >
                    streaming
                  </span>
                </div>

                <div className="divide-y" style={{ borderColor: 'var(--border-color)' }}>
                  {MOCK_EXCHANGE.map((m, i) => (
                    <div key={i} className="p-4 sm:p-5">
                      {m.role === 'user' ? (
                        <div className="flex gap-3">
                          <span
                            className="shrink-0 w-6 h-6 rounded-md flex items-center justify-center text-[10px] font-semibold"
                            style={{ background: 'var(--accent-subtle)', color: 'var(--accent)' }}
                          >
                            You
                          </span>
                          <p className="text-sm leading-relaxed pt-0.5">{m.text}</p>
                        </div>
                      ) : (
                        <div className="flex gap-3">
                          <span
                            className="shrink-0 w-6 h-6 rounded-md flex items-center justify-center"
                            style={{ background: 'var(--accent-subtle)', color: 'var(--accent)' }}
                          >
                            <Zap className="w-3.5 h-3.5" aria-hidden="true" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm leading-relaxed mb-3" style={{ color: 'var(--text-secondary)' }}>
                              {m.text}
                            </p>
                            <pre
                              className="text-[11.5px] sm:text-xs leading-relaxed overflow-x-auto rounded-lg p-3.5 font-mono"
                              style={{
                                background: 'var(--bg-main)',
                                border: '1px solid var(--border-color)',
                                color: 'var(--text-primary)',
                              }}
                            >
                              <code>{m.code}</code>
                            </pre>
                            <p className="mt-2 text-[10.5px] font-mono" style={{ color: 'var(--text-muted)' }}>
                              {m.meta}
                            </p>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {/* composer */}
                <div
                  className="flex items-center gap-3 px-4 h-14 border-t"
                  style={{ borderColor: 'var(--border-color)', background: 'var(--bg-sidebar)' }}
                >
                  <span className="text-sm" style={{ color: 'var(--text-muted)' }}>
                    Ask Aether to build something…
                  </span>
                  <span
                    className="ml-auto inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium"
                    style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                  >
                    <Code2 className="w-3 h-3" aria-hidden="true" />
                    Run
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ------------------------------------------------- CAPABILITIES */}
        <section id="capabilities" aria-labelledby="cap-heading" className="relative max-w-6xl mx-auto px-5 sm:px-8 py-20 sm:py-28">
          <div className="max-w-2xl mb-14">
            <p className="text-[11px] font-mono uppercase tracking-wider mb-3" style={{ color: 'var(--accent)' }}>
              01 — What it does
            </p>
            <h2 id="cap-heading" className="font-display text-2xl sm:text-3xl font-semibold tracking-tight mb-4">
              Six things it actually does
            </h2>
            <p className="text-sm sm:text-base leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              No vague promises. Each of these is wired into the running app today.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {CAPABILITIES.map((c) => {
              const Icon = c.icon;
              return (
                <div
                  key={c.title}
                  className="aether-card p-6 flex flex-col"
                >
                  <div className="flex items-start justify-between mb-4">
                    <div
                      className="w-9 h-9 rounded-lg flex items-center justify-center"
                      style={{ background: 'var(--accent-subtle)' }}
                    >
                      <Icon className="w-[17px] h-[17px]" style={{ color: 'var(--accent)' }} aria-hidden="true" />
                    </div>
                    <span
                      className="text-[10px] font-mono px-1.5 py-0.5 rounded border"
                      style={{ color: 'var(--text-muted)', borderColor: 'var(--border-color)' }}
                    >
                      {c.tag}
                    </span>
                  </div>
                  <h3 className="text-[15px] font-semibold mb-2">{c.title}</h3>
                  <p className="text-[13px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    {c.body}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* ------------------------------------------------ ARCHITECTURE */}
        <section
          id="architecture"
          aria-labelledby="arch-heading"
          className="relative border-y"
          style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
        >
          <div className="max-w-6xl mx-auto px-5 sm:px-8 py-20 sm:py-28">
            <div className="grid lg:grid-cols-2 gap-12 lg:gap-16 items-center">
              <div>
                <p className="text-[11px] font-mono uppercase tracking-wider mb-3" style={{ color: 'var(--accent)' }}>
                  02 — Under the hood
                </p>
                <h2 id="arch-heading" className="font-display text-2xl sm:text-3xl font-semibold tracking-tight mb-5">
                  When one provider dies, you never see it
                </h2>
                <p className="text-sm sm:text-base leading-relaxed mb-6" style={{ color: 'var(--text-secondary)' }}>
                  Requests hit a router that classifies the failure. Retryable errors —
                  rate limits and 5xx — fall through to the next backend. Non-retryable
                  ones surface immediately, because retrying a rejected request just
                  wastes your quota.
                </p>
                <ul className="space-y-3">
                  {[
                    'Falls back mid-stream without duplicating text already sent',
                    'Every call is metered, including anonymous traffic',
                    'Plan limits reset monthly, per owner, in UTC',
                  ].map((point) => (
                    <li key={point} className="flex items-start gap-2.5 text-sm">
                      <Check className="w-4 h-4 mt-0.5 shrink-0" style={{ color: 'var(--accent)' }} aria-hidden="true" />
                      <span style={{ color: 'var(--text-secondary)' }}>{point}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* provider chain */}
              <div
                className="rounded-2xl border p-5 sm:p-6 font-mono text-xs"
                style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}
              >
                <div className="text-[10px] uppercase tracking-wider mb-4" style={{ color: 'var(--text-muted)' }}>
                  provider chain
                </div>
                <ol className="space-y-2">
                  {PROVIDERS.map((p, i) => (
                    <li key={p.name}>
                      <div
                        className="flex items-center gap-3 px-3 py-2.5 rounded-lg border"
                        style={{
                          borderColor: p.role === 'primary' ? 'color-mix(in srgb, var(--accent) 40%, transparent)' : 'var(--border-color)',
                          background: p.role === 'primary' ? 'var(--accent-subtle)' : 'transparent',
                        }}
                      >
                        <span className="text-[10px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                          {String(i + 1).padStart(2, '0')}
                        </span>
                        <span className="flex-1 truncate">{p.name}</span>
                        {i === 0 ? (
                          <span
                            className="text-[9px] px-1.5 py-0.5 rounded"
                            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                          >
                            200 · 214ms
                          </span>
                        ) : (
                          <span className="text-[9px] px-1.5 py-0.5 rounded" style={{ color: 'var(--text-muted)' }}>
                            standby
                          </span>
                        )}
                      </div>
                    </li>
                  ))}
                </ol>
                <p className="mt-4 text-[10.5px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  Retries only on 429 and 5xx. A 401 or 400 returns immediately — retrying a
                  rejected request cannot succeed and would burn your quota.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* -------------------------------------------------- PRIVACY */}
        <section className="max-w-4xl mx-auto px-5 sm:px-8 py-20 sm:py-24">
          <div className="flex flex-col sm:flex-row gap-6 sm:items-start">
            <div
              className="shrink-0 w-11 h-11 rounded-xl flex items-center justify-center"
              style={{ background: 'var(--accent-subtle)' }}
            >
              <ShieldCheck className="w-5 h-5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-xl sm:text-2xl font-semibold tracking-tight mb-3">
                Your conversations are not a training set
              </h2>
              <p className="text-sm sm:text-base leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                Row-level security is enabled on every table, so the public API key cannot
                read a single message — not even by accident, and not even from the
                browser. Bring your own provider keys, and your inference traffic never
                touches an intermediary we control.
              </p>
            </div>
          </div>
        </section>

        {/* ------------------------------------------------------ CTA */}
        <section className="max-w-3xl mx-auto px-5 sm:px-8 pb-24">
          <div
            className="relative overflow-hidden rounded-2xl border p-8 sm:p-12 text-center"
            style={{
              borderColor: 'color-mix(in srgb, var(--accent) 22%, var(--border-color))',
              background: 'linear-gradient(160deg, var(--accent-subtle), transparent 62%)',
            }}
          >
            <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight mb-3">
              Point it at something real
            </h2>
            <p className="text-sm leading-relaxed mb-7 max-w-md mx-auto" style={{ color: 'var(--text-secondary)' }}>
              Free tier covers a thousand messages a month. No card, no sales call.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
              <Link
                href="/login?mode=signup"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl text-sm font-medium transition-all duration-200 hover:brightness-110"
                style={{
                  background: 'var(--accent)',
                  color: 'var(--accent-contrast)',
                  boxShadow: '0 10px 28px -10px rgba(0, 102, 255, 0.75)',
                }}
              >
                Create free account
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
              <Link
                href="/chat"
                className="w-full sm:w-auto inline-flex items-center justify-center px-6 py-3 rounded-xl border text-sm font-medium transition-all duration-200"
                style={{ borderColor: 'var(--border-color)', color: 'var(--text-primary)' }}
              >
                Skip the account
              </Link>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
