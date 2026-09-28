import type { Metadata } from 'next';
import { CompanyShell } from '@/components/site/CompanyShell';

export const metadata: Metadata = {
  title: 'Changelog',
  description: 'What is new in Aether.',
};

const RELEASES = [
  {
    version: '1.3',
    date: 'September 2026',
    items: [
      'Tools: web search, image generation, and a real remote code sandbox.',
      'Image understanding with a free vision model.',
      'Persistent memory and custom agents.',
      'Slash commands and live tool-call status.',
      'Accessible sign-in page, landing refresh, and legal pages.',
    ],
  },
  {
    version: '1.2',
    date: 'August 2026',
    items: [
      'Usage metering, plan limits, and billing pages.',
      'Shared public conversation links.',
      'Command palette (Ctrl/Cmd+K).',
      'Folder and tag organization.',
    ],
  },
  {
    version: '1.0',
    date: 'July 2026',
    items: [
      'Initial release: resilient multi-provider chat.',
      'Canvas artifacts, voice mode, and document attachments.',
    ],
  },
];

export default function ChangelogPage() {
  return (
    <CompanyShell>
      <h1 className="text-2xl font-medium tracking-tight mb-4">Changelog</h1>
      <p className="text-sm leading-relaxed text-slate-600 dark:text-[#b4b4b4] mb-10">
        Notable changes and improvements to Aether.
      </p>

      <div className="space-y-8">
        {RELEASES.map((r) => (
          <section
            key={r.version}
            className="relative pl-6 border-l border-slate-200 dark:border-white/[0.08]"
          >
            <span className="absolute -left-1.5 top-1 w-3 h-3 rounded-full bg-slate-300 dark:bg-[#3a3a3a]" />
            <div className="flex items-center gap-3 mb-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-[#ededed]">
                v{r.version}
              </h2>
              <span className="text-[11px] text-slate-400">{r.date}</span>
            </div>
            <ul className="space-y-1.5">
              {r.items.map((item) => (
                <li key={item} className="text-xs text-slate-600 dark:text-[#b4b4b4] leading-relaxed">
                  {item}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </CompanyShell>
  );
}