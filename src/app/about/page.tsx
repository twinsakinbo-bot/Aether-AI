import type { Metadata } from 'next';
import { CompanyShell } from '@/components/site/CompanyShell';

export const metadata: Metadata = {
  title: 'About',
  description: 'What Aether is and the principles behind it.',
};

const VALUES = [
  {
    title: 'Calm by design',
    body: 'Aether removes clutter so you can focus on the work, not the tool.',
  },
  {
    title: 'Resilient',
    body: 'Multiple inference providers with automatic failover keep you moving.',
  },
  {
    title: 'Yours',
    body: 'Bring your own keys. Your data stays in your deployment.',
  },
  {
    title: 'Capable',
    body: 'Tools, documents, vision, and a real sandbox — all in one place.',
  },
];

export default function AboutPage() {
  return (
    <CompanyShell>
      <article>
      <h1 className="text-2xl font-medium tracking-tight mb-4">About Aether</h1>
      <p className="text-sm leading-relaxed text-slate-600 dark:text-[#b4b4b4] mb-10">
        Aether is an AI workspace built for focused work. It brings together resilient
        multi-provider inference, specialized modes, document context, image understanding, and a
        real code sandbox behind one calm interface. It is designed to be dependable, private, and
        pleasant to use every day.
      </p>

      <h2 className="text-sm font-semibold text-slate-900 dark:text-[#ededed] mb-4">
        What we believe
      </h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {VALUES.map((v) => (
          <div
            key={v.title}
            className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.08]"
          >
            <h3 className="text-sm font-medium text-slate-900 dark:text-[#ededed] mb-1">
              {v.title}
            </h3>
            <p className="text-xs text-slate-500 dark:text-[#8a8a8a] leading-relaxed">{v.body}</p>
          </div>
        ))}
      </div>

      <h2 className="text-sm font-semibold text-slate-900 dark:text-[#ededed] mt-10 mb-3">
        Get in touch
      </h2>
      <p className="text-sm leading-relaxed text-slate-600 dark:text-[#b4b4b4]">
        Questions, ideas, or partnership? Reach us via the{' '}
        <a href="/contact" className="underline hover:text-slate-900 dark:hover:text-[#ededed]">
          contact page
        </a>
        .
      </p>
      </article>
    </CompanyShell>
  );
}