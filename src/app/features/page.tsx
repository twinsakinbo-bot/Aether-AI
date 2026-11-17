import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { GatewayShell } from '@/components/site/GatewayShell';

export const metadata = {
  title: 'Features · Aether',
  description: 'What the Aether gateway does for every request you send through it.',
};

/**
 * Features page.
 *
 * Written like a spec sheet rather than a pitch: numbered chapters, plain
 * sentences, no icon grid.
 */
const CHAPTERS = [
  {
    n: '01',
    title: 'One endpoint',
    body: 'Keep your OpenAI client. Change the base URL and the key. The request body, streaming and tool calls stay exactly as they were.',
  },
  {
    n: '02',
    title: 'Failover inside the call',
    body: 'If a backend rate-limits you or returns a 5xx, the router tries the same model elsewhere, then a model of the same tier. Your code sees one response.',
  },
  {
    n: '03',
    title: 'Ids that do not move',
    body: 'Model ids are ours, not the supplier’s. When a model changes backend, nothing in your code changes with it.',
  },
  {
    n: '04',
    title: 'A live catalogue',
    body: 'The model list is pulled from the providers on a schedule, so what you see in the catalogue is what you can call right now.',
  },
  {
    n: '05',
    title: 'Usage you can read',
    body: 'Every request is logged with its tokens, latency and the model that answered it. Filter it in the dashboard or pull it from the API.',
  },
  {
    n: '06',
    title: 'Text, images, audio, video',
    body: 'Chat completions, image and video generation, speech and transcription all sit behind the same key.',
  },
];

export default function FeaturesPage() {
  return (
    <GatewayShell width="wide">
      <section className="pt-20 sm:pt-28 pb-16">
        <p className="cine-eyebrow mb-6">Features</p>
        <h1 className="cine-title text-5xl sm:text-7xl max-w-[14ch]">
          Built for the request, <span className="cine-serif">not the demo.</span>
        </h1>
        <p className="mt-8 max-w-[52ch] text-[17px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          Six things the gateway does on every call, so you don’t have to.
        </p>
      </section>

      <div className="cine-rule" />

      <section>
        {CHAPTERS.map((c) => (
          <article
            key={c.n}
            className="reveal grid sm:grid-cols-12 gap-4 sm:gap-8 py-12 border-b"
            style={{ borderColor: 'var(--border-color)' }}
          >
            <span className="sm:col-span-2 font-mono text-sm tabular-nums" style={{ color: 'var(--text-muted)' }}>
              {c.n}
            </span>
            <h2 className="sm:col-span-4 font-display text-2xl sm:text-3xl font-medium tracking-[-0.015em]">
              {c.title}
            </h2>
            <p className="sm:col-span-6 text-[15px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              {c.body}
            </p>
          </article>
        ))}
      </section>

      <section className="reveal py-24 flex flex-col sm:flex-row sm:items-end justify-between gap-8">
        <h2 className="cine-title text-4xl sm:text-5xl max-w-[16ch]">
          Try it with <span className="cine-serif">ten million</span> free tokens.
        </h2>
        <div className="flex gap-3">
          <Link href="/login?mode=signup" className="btn btn-primary btn-lg">
            Create account <ArrowRight className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
          </Link>
          <Link href="/docs" className="btn btn-ghost btn-lg">
            Docs
          </Link>
        </div>
      </section>
    </GatewayShell>
  );
}
