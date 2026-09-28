import Link from 'next/link';
import {
  ArrowRight,
  Layers,
  ShieldCheck,
  Zap,
  Code2,
  FileText,
  GitBranch,
  MessageSquare,
  Sparkles,
  Rocket,
} from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import { SiteFooter } from '@/components/site/SiteFooter';

const FEATURES = [
  {
    icon: Zap,
    title: 'Resilient by default',
    body: 'Automatic failover across multiple inference providers keeps responses flowing.',
  },
  {
    icon: Layers,
    title: 'Specialized modes',
    body: 'Switch between general, engineering, research, and writing personas.',
  },
  {
    icon: FileText,
    title: 'Document context',
    body: 'Attach files and ground answers in your own material.',
  },
  {
    icon: Code2,
    title: 'Artifacts & canvas',
    body: 'Open generated code in a side-by-side editor with syntax highlighting.',
  },
  {
    icon: GitBranch,
    title: 'Conversation control',
    body: 'Pin, rename, search, and share your threads.',
  },
  {
    icon: ShieldCheck,
    title: 'Private by design',
    body: 'Bring your own keys. Data stays in your deployment.',
  },
];

const STEPS = [
  {
    icon: MessageSquare,
    title: 'Start a conversation',
    body: 'Ask anything — from quick questions to long-form drafting.',
  },
  {
    icon: Sparkles,
    title: 'Choose a mode',
    body: 'Pick a persona so Aether matches the tone and rigor you need.',
  },
  {
    icon: Rocket,
    title: 'Ship your work',
    body: 'Open code in the canvas, attach documents, and export when ready.',
  },
];

export default function LandingPage() {
  return (
    <div className="relative min-h-screen flex flex-col" style={{ background: 'var(--bg-main)', color: 'var(--text-primary)' }}>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50 focus:px-3 focus:py-2 focus:rounded-lg focus:bg-[var(--accent)] focus:text-white focus:text-sm"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-30 h-16 px-6 flex items-center justify-between border-b border-[var(--border-color)] aether-glass">
        <Link
          href="/"
          className="flex items-center gap-2.5 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          <Logo size="sm" />
          <span className="text-sm font-semibold tracking-tight">Aether</span>
        </Link>
        <nav aria-label="Primary" className="flex items-center gap-2 sm:gap-5 text-sm">
          <Link
            href="/pricing"
            className="hidden sm:inline transition-colors"
            style={{ color: 'var(--text-secondary)' }}
          >
            Pricing
          </Link>
          <Link
            href="/login"
            className="transition-colors"
            style={{ color: 'var(--text-secondary)' }}
          >
            Sign in
          </Link>
          <Link
            href="/login?mode=signup"
            className="px-3.5 py-1.5 rounded-lg font-medium transition-all duration-200"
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
        {/* HERO */}
        <section className="relative overflow-hidden">
          <div className="aether-glow absolute inset-0" aria-hidden="true" />
          <div className="aether-grid absolute inset-0" aria-hidden="true" />

          <div className="relative z-10 max-w-4xl mx-auto px-6 pt-24 sm:pt-32 pb-24 text-center">
            <span
              className="inline-flex items-center gap-2 px-3 py-1 mb-7 text-[11px] font-medium uppercase tracking-wider rounded-full border"
              style={{
                borderColor: 'color-mix(in srgb, var(--accent) 35%, transparent)',
                background: 'var(--accent-subtle)',
                color: 'var(--accent)',
              }}
            >
              <span className="w-1.5 h-1.5 rounded-full animate-glow" style={{ background: 'var(--accent)' }} />
              AI workspace
            </span>

            <h1
              className="font-display text-[2.6rem] sm:text-6xl font-semibold tracking-tight leading-[1.08] mb-6"
              style={{ animation: 'fade-up 0.55s cubic-bezier(0.16,1,0.3,1) both' }}
            >
              <span className="aether-gradient-text">A calmer way</span>
              <br />
              to work with AI.
            </h1>

            <p
              className="text-base sm:text-lg leading-relaxed max-w-xl mx-auto mb-10"
              style={{
                color: 'var(--text-secondary)',
                animation: 'fade-up 0.55s cubic-bezier(0.16,1,0.3,1) 0.08s both',
              }}
            >
              Aether brings resilient multi-provider inference, specialized modes, and document
              context into one focused interface.
            </p>

            <div
              className="flex flex-col sm:flex-row items-center justify-center gap-3"
              style={{ animation: 'fade-up 0.55s cubic-bezier(0.16,1,0.3,1) 0.16s both' }}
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
                Start a conversation
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
              <Link
                href="/chat"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border text-sm font-medium transition-all duration-200 hover:bg-[var(--accent-subtle)]"
                style={{ borderColor: 'var(--border-color)', color: 'var(--text-primary)' }}
              >
                Try without an account
              </Link>
            </div>

            {/* trust row */}
            <div
              className="mt-14 flex flex-wrap items-center justify-center gap-x-7 gap-y-3 text-xs"
              style={{
                color: 'var(--text-muted)',
                animation: 'fade-up 0.55s cubic-bezier(0.16,1,0.3,1) 0.24s both',
              }}
            >
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
                Bring your own keys
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
                Multi-provider failover
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Code2 className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
                Real code sandbox
              </span>
            </div>
          </div>
        </section>

        {/* HOW IT WORKS */}
        <section aria-labelledby="how-heading" className="relative max-w-4xl mx-auto px-6 pb-24">
          <h2
            id="how-heading"
            className="text-center text-xs font-medium uppercase tracking-wider mb-12"
            style={{ color: 'var(--text-muted)' }}
          >
            How it works
          </h2>
          <ol className="grid grid-cols-1 sm:grid-cols-3 gap-6">
            {STEPS.map((step, i) => {
              const Icon = step.icon;
              return (
                <li
                  key={step.title}
                  className="aether-card p-6 text-center"
                  style={{ animation: `fade-up 0.5s cubic-bezier(0.16,1,0.3,1) ${0.1 + i * 0.08}s both` }}
                >
                  <div
                    className="w-11 h-11 mx-auto rounded-2xl flex items-center justify-center mb-4"
                    style={{ background: 'var(--accent-subtle)' }}
                  >
                    <Icon className="w-5 h-5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
                  </div>
                  <span className="text-[11px] font-medium tabular-nums" style={{ color: 'var(--accent)' }}>
                    Step {i + 1}
                  </span>
                  <h3 className="text-sm font-semibold mt-1 mb-1.5">{step.title}</h3>
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    {step.body}
                  </p>
                </li>
              );
            })}
          </ol>
        </section>

        {/* FEATURES */}
        <section aria-labelledby="features-heading" className="max-w-6xl mx-auto px-6 pb-28">
          <h2
            id="features-heading"
            className="text-center text-xs font-medium uppercase tracking-wider mb-12"
            style={{ color: 'var(--text-muted)' }}
          >
            Everything you need
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {FEATURES.map((feature) => {
              const Icon = feature.icon;
              return (
                <div key={feature.title} className="aether-card p-6">
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center mb-4"
                    style={{ background: 'var(--accent-subtle)' }}
                  >
                    <Icon className="w-[18px] h-[18px]" style={{ color: 'var(--accent)' }} aria-hidden="true" />
                  </div>
                  <h3 className="text-sm font-semibold mb-1.5">{feature.title}</h3>
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    {feature.body}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* CTA */}
        <section className="max-w-3xl mx-auto px-6 pb-28">
          <div
            className="relative overflow-hidden rounded-3xl border p-10 sm:p-14 text-center"
            style={{
              borderColor: 'color-mix(in srgb, var(--accent) 22%, var(--border-color))',
              background: 'linear-gradient(160deg, var(--accent-subtle), transparent 62%)',
            }}
          >
            <div
              className="absolute inset-0 pointer-events-none"
              aria-hidden="true"
              style={{
                background:
                  'radial-gradient(30rem 14rem at 50% 0%, rgba(0,102,255,0.18), transparent 70%)',
              }}
            />
            <div className="relative">
              <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight mb-3">
                Ready to get started?
              </h2>
              <p
                className="text-sm leading-relaxed mb-8 max-w-md mx-auto"
                style={{ color: 'var(--text-secondary)' }}
              >
                Create a free account to save conversations, or jump straight in.
              </p>
              <Link
                href="/login?mode=signup"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-medium transition-all duration-200 hover:brightness-110"
                style={{
                  background: 'var(--accent)',
                  color: 'var(--accent-contrast)',
                  boxShadow: '0 10px 28px -10px rgba(0, 102, 255, 0.75)',
                }}
              >
                Create free account
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
