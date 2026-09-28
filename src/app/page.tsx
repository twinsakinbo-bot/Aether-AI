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
    <div className="min-h-screen bg-[#fafafa] dark:bg-[#0a0a0a] text-slate-900 dark:text-[#ededed]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50 focus:px-3 focus:py-2 focus:rounded-lg focus:bg-[#111111] dark:focus:bg-[#ededed] focus:text-white dark:focus:text-[#0a0a0a] focus:text-sm"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-10 h-16 px-6 flex items-center justify-between border-b border-slate-200 dark:border-white/[0.06] bg-[#fafafa]/80 dark:bg-[#0a0a0a]/80 backdrop-blur">
        <Link href="/" className="flex items-center gap-2.5">
          <Logo size="sm" />
          <span className="text-sm font-semibold tracking-tight">Aether</span>
        </Link>
        <nav aria-label="Primary" className="flex items-center gap-2 sm:gap-4 text-sm">
          <Link
            href="/pricing"
            className="hidden sm:inline text-slate-500 dark:text-[#8a8a8a] hover:text-slate-900 dark:hover:text-[#ededed] transition-colors"
          >
            Pricing
          </Link>
          <Link
            href="/login"
            className="text-slate-500 dark:text-[#8a8a8a] hover:text-slate-900 dark:hover:text-[#ededed] transition-colors"
          >
            Sign in
          </Link>
          <Link
            href="/login?mode=signup"
            className="px-3.5 py-1.5 rounded-lg bg-[#111111] dark:bg-[#ededed] text-white dark:text-[#0a0a0a] font-medium hover:opacity-90 transition-opacity focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-400"
          >
            Get started
          </Link>
        </nav>
      </header>

      <main id="main">
        <section className="max-w-3xl mx-auto px-6 pt-24 pb-20 text-center">
          <span className="inline-block px-3 py-1 mb-6 text-[11px] font-medium uppercase tracking-wider rounded-full border border-slate-200 dark:border-white/[0.08] text-slate-500 dark:text-[#8a8a8a]">
            AI workspace
          </span>
          <h1 className="text-4xl sm:text-5xl font-medium tracking-tight leading-tight mb-6">
            A calmer way to work with AI.
          </h1>
          <p className="text-base sm:text-lg text-slate-500 dark:text-[#8a8a8a] leading-relaxed max-w-xl mx-auto mb-10">
            Aether brings resilient multi-provider inference, specialized modes, and document
            context into one focused interface.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link
              href="/login?mode=signup"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#111111] dark:bg-[#ededed] text-white dark:text-[#0a0a0a] text-sm font-medium hover:opacity-90 transition-opacity"
            >
              Start a conversation
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
            <Link
              href="/chat"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] text-sm font-medium text-slate-700 dark:text-[#ededed] hover:bg-slate-100 dark:hover:bg-white/[0.04] transition-colors"
            >
              Try without an account
            </Link>
          </div>
        </section>

        <section aria-labelledby="how-heading" className="max-w-3xl mx-auto px-6 pb-24">
          <h2 id="how-heading" className="text-center text-xs font-medium uppercase tracking-wider text-slate-400 mb-10">
            How it works
          </h2>
          <ol className="grid grid-cols-1 sm:grid-cols-3 gap-8">
            {STEPS.map((step, i) => {
              const Icon = step.icon;
              return (
                <li key={step.title} className="text-center">
                  <div className="w-10 h-10 mx-auto rounded-xl bg-slate-100 dark:bg-white/[0.06] flex items-center justify-center mb-4">
                    <Icon className="w-5 h-5 text-slate-600 dark:text-[#b4b4b4]" aria-hidden="true" />
                  </div>
                  <span className="text-[11px] font-medium text-slate-400 tabular-nums">Step {i + 1}</span>
                  <h3 className="text-sm font-semibold mt-1 mb-1.5">{step.title}</h3>
                  <p className="text-xs text-slate-500 dark:text-[#8a8a8a] leading-relaxed">{step.body}</p>
                </li>
              );
            })}
          </ol>
        </section>

        <section aria-labelledby="features-heading" className="max-w-5xl mx-auto px-6 pb-28">
          <h2 id="features-heading" className="text-center text-xs font-medium uppercase tracking-wider text-slate-400 mb-10">
            Everything you need
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-px rounded-xl overflow-hidden border border-slate-200 dark:border-white/[0.08] bg-slate-200 dark:bg-white/[0.06]">
            {FEATURES.map((feature) => {
              const Icon = feature.icon;
              return (
                <div
                  key={feature.title}
                  className="p-6 bg-[#fafafa] dark:bg-[#0a0a0a] hover:bg-white dark:hover:bg-[#111111] transition-colors"
                >
                  <Icon className="w-5 h-5 text-slate-400 mb-4" aria-hidden="true" />
                  <h3 className="text-sm font-semibold mb-1.5">{feature.title}</h3>
                  <p className="text-xs text-slate-500 dark:text-[#8a8a8a] leading-relaxed">
                    {feature.body}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        <section className="max-w-3xl mx-auto px-6 pb-28">
          <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111111] p-10 text-center">
            <h2 className="text-2xl font-medium tracking-tight mb-3">Ready to get started?</h2>
            <p className="text-sm text-slate-500 dark:text-[#8a8a8a] mb-7 max-w-md mx-auto">
              Create a free account to save conversations, or jump straight in.
            </p>
            <Link
              href="/login?mode=signup"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#111111] dark:bg-[#ededed] text-white dark:text-[#0a0a0a] text-sm font-medium hover:opacity-90 transition-opacity"
            >
              Create free account
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}