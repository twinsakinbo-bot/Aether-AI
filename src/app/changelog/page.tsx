import type { Metadata } from 'next';
import { GatewayShell } from '@/components/site/GatewayShell';

export const metadata: Metadata = {
  title: 'Changelog',
  description: 'What changed in the Aether gateway.',
};

/**
 * The changelog.
 *
 * The entries track the gateway itself: the routing layer, the provider
 * registry, the catalogue, and the metering. Each one is a thing that is true
 * of the code today, so the list doubles as a summary of how the service is
 * put together.
 */

const RELEASES: {
  version: string;
  date: string;
  headline: string;
  items: string[];
}[] = [
  {
    version: '2.0',
    date: 'October 2026',
    headline: 'The gateway ships',
    items: [
      'One OpenAI-compatible endpoint at POST /api/v1/chat/completions, with streaming and tool calls.',
      'Model ids published by Aether, so an id keeps working when the backend behind it changes.',
      'Automatic routing with model "auto", which picks a model from what the request contains.',
      'Failover between providers inside a single request, with x-aether-provider naming the backend that answered.',
      'Token metering against a monthly allowance, checked before a request reaches a provider.',
      'A catalogue pulled live from the providers and deduplicated, so a model offered twice appears once.',
    ],
  },
  {
    version: '1.4',
    date: 'September 2026',
    headline: 'Routing and metering',
    items: [
      'Token counts read from what the provider reports rather than an estimate on our side.',
      'A priority order per provider that an operator can change without a redeploy.',
      'Request logs recording the backend, the latency, the status code, and the token counts.',
      'Quota checks that refuse a request with a 402 and the remaining balance before it is sent.',
    ],
  },
  {
    version: '1.2',
    date: 'August 2026',
    headline: 'The provider layer',
    items: [
      'A provider registry held in the database, with keys kept server side and never sent to a client.',
      'A catalogue pull from each provider, deduplicated so a model served twice is listed once.',
      'Context window, price per million tokens, and capabilities recorded next to each published id.',
    ],
  },
  {
    version: '1.0',
    date: 'July 2026',
    headline: 'The first routing layer',
    items: [
      'The first version of the router, running against two providers.',
      'Published ids with a single backend behind each one, and a catalog of what each backend served.',
    ],
  },
];

export default function ChangelogPage() {
  return (
    <GatewayShell width="narrow">
      <div className="py-14 sm:py-20">
        <header className="mb-14">
          <p
            className="text-[11px] font-mono uppercase tracking-wider mb-3"
            style={{ color: 'var(--accent)' }}
          >
            Changelog
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight mb-4">
            What changed in the gateway
          </h1>
          <p
            className="text-sm sm:text-base leading-relaxed max-w-[58ch]"
            style={{ color: 'var(--text-secondary)' }}
          >
            Releases that changed how requests are routed, how models are
            published, and how tokens are counted.
          </p>
        </header>

        <div className="space-y-10">
          {RELEASES.map((release) => (
            <section
              key={release.version}
              className="relative pl-7"
              style={{ borderLeft: '1px solid var(--border-color)' }}
            >
              <span
                className="absolute -left-[5px] top-1.5 w-2.5 h-2.5 rounded-full"
                style={{
                  background: 'var(--accent)',
                  boxShadow: '0 0 0 3px var(--bg-main)',
                }}
                aria-hidden="true"
              />

              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mb-1.5">
                <h2 className="font-display text-lg font-semibold tracking-tight">
                  v{release.version}
                </h2>
                <span
                  className="text-[11px] font-mono uppercase tracking-wider"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {release.date}
                </span>
              </div>
              <p
                className="text-[13.5px] mb-4"
                style={{ color: 'var(--text-secondary)' }}
              >
                {release.headline}
              </p>

              <ul className="space-y-2">
                {release.items.map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <span
                      className="mt-[9px] w-1 h-1 rounded-full shrink-0"
                      style={{ background: 'var(--text-muted)' }}
                      aria-hidden="true"
                    />
                    <span
                      className="text-[13.5px] leading-relaxed"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {item}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </GatewayShell>
  );
}
