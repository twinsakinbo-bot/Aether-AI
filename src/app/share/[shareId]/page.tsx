import Link from 'next/link';
import { ArrowRight, BookOpen, Cpu, Wallet } from 'lucide-react';
import { GatewayShell } from '@/components/site/GatewayShell';

/**
 * The shared link route.
 *
 * Shared transcripts belonged to a version of the product that kept the
 * exchanges on its own servers. A gateway does not keep them: a request goes
 * out to a provider and the response comes back to the caller, so there is
 * nothing here for a link to point at.
 *
 * The route stays so that a link saved from the old site lands on an
 * explanation rather than an error.
 */

export default async function SharedLinkPage({
  params,
}: {
  params: Promise<{ shareId: string }>;
}) {
  const { shareId } = await params;

  const PLACES = [
    {
      title: 'Model catalogue',
      href: '/models',
      icon: Cpu,
      what: 'Every published model, with the price and the context window.',
    },
    {
      title: 'Documentation',
      href: '/docs',
      icon: BookOpen,
      what: 'The endpoint, the request body, the headers, and the error codes.',
    },
    {
      title: 'Pricing',
      href: '/pricing',
      icon: Wallet,
      what: 'The monthly token and request allowance on each plan.',
    },
  ];

  return (
    <GatewayShell width="narrow">
      <div className="py-16 sm:py-24">
        <header className="mb-10">
          <p
            className="text-xs font-medium mb-3"
            style={{ color: 'var(--accent)' }}
          >
            Shared link
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-medium tracking-[-0.02em] mb-5">
            There is no transcript to show
          </h1>
          <p
            className="text-sm sm:text-base leading-relaxed max-w-[58ch]"
            style={{ color: 'var(--text-secondary)' }}
          >
            Aether is an API gateway. A request goes out to the provider the
            gateway picks and the response comes back to your application. The
            prompt is not stored on this side, so there is no exchange for a
            link to point at.
          </p>
          <p
            className="text-sm sm:text-base leading-relaxed max-w-[58ch] mt-4"
            style={{ color: 'var(--text-secondary)' }}
          >
            Shared transcripts were a feature of an earlier version of the
            product. They are not part of the gateway.
          </p>
        </header>

        <ul className="space-y-2.5">
          {PLACES.map((place) => {
            const Icon = place.icon;
            return (
              <li key={place.href}>
                <Link href={place.href} className="aether-card p-4 flex items-start gap-3.5">
                  <Icon
                    className="w-4 h-4 mt-0.5 shrink-0"
                    strokeWidth={1.5}
                    style={{ color: 'var(--accent)' }}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="font-display text-[14px] font-medium block mb-0.5">
                      {place.title}
                    </span>
                    <span
                      className="block text-[12.5px] leading-relaxed"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {place.what}
                    </span>
                  </span>
                  <ArrowRight
                    className="w-4 h-4 mt-0.5 shrink-0"
                    strokeWidth={1.5}
                    style={{ color: 'var(--text-muted)' }}
                    aria-hidden="true"
                  />
                </Link>
              </li>
            );
          })}
        </ul>

        <p className="mt-8 font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
          Link id: {shareId}
        </p>
      </div>
    </GatewayShell>
  );
}
