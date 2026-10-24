import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ArrowRight,
  Gauge,
  KeyRound,
  Layers,
  Radar,
  Route,
  ShieldCheck,
} from 'lucide-react';
import { GatewayShell } from '@/components/site/GatewayShell';

export const metadata: Metadata = {
  title: 'About',
  description:
    'Aether is an AI gateway: it resolves a model id to a provider, routes the request, fails over when a backend fails, and meters the tokens.',
};

/**
 * The about page.
 *
 * It describes the mechanism rather than the marketing. A reader should finish
 * the page knowing exactly what happens between their application and the
 * provider that serves the call.
 */

const PIPELINE: {
  step: string;
  title: string;
  body: string;
  icon: typeof KeyRound;
}[] = [
  {
    step: '01',
    title: 'The key identifies the account',
    body:
      'Every call carries a bearer token that looks like aether_live_ followed by a random secret. Only a hash of that secret is stored, so the key itself cannot be read back out of the dashboard later. Revoking a key in the dashboard makes it stop working immediately.',
    icon: KeyRound,
  },
  {
    step: '02',
    title: 'The model id is resolved',
    body:
      'An explicit id is looked up in the published catalogue. The id "auto" lets the gateway choose instead: an image in the request steers it to a vision model, a reasoning budget steers it to a reasoning model, and anything else takes a balanced model.',
    icon: Layers,
  },
  {
    step: '03',
    title: 'A provider is picked',
    body:
      'Providers are ordered by priority and the first enabled one that serves the model takes the call. The catalogue is pulled live from the providers themselves and deduplicated, so a model that two backends offer appears once under an id Aether owns.',
    icon: Route,
  },
  {
    step: '04',
    title: 'The request is forwarded',
    body:
      'The body is the OpenAI shape and the response comes back in that shape, streaming included. Your prompt goes to the provider we routed it to. The provider keys in the registry are ours, so your code never carries a provider credential.',
    icon: ShieldCheck,
  },
  {
    step: '05',
    title: 'The tokens are metered',
    body:
      'The token counts the provider reports are recorded against the account and summed over the calendar month. The allowance on the plan is checked before a request is sent, so a call that would push you past the ceiling is refused instead of billed.',
    icon: Gauge,
  },
];

const FAILOVER = [
  'A rate limit or a server error from the first backend moves the request to the next backend that serves the same model, and then to another model of the same tier.',
  'Your code receives an ordinary response, and the body names the model that answered it.',
  'If a different model ended up answering, x-aether-substitute is set to 1 so the substitution is visible in your logs.',
  'A malformed request, a rejected key, or a missing allowance comes back straight away, because retrying those cannot work.',
];

const PRINCIPLES = [
  {
    title: 'One contract',
    body: 'The request and response shapes are the OpenAI ones, and they stay that way when the backends underneath change.',
  },
  {
    title: 'Ids we own',
    body: 'The catalogue is published under ids Aether controls, so a model can move to a different provider without breaking your code.',
  },
  {
    title: 'Honest metering',
    body: 'Token counts come from what the provider reports, not from an estimate on our side.',
  },
  {
    title: 'Visible failures',
    body: 'Every substitution is flagged in a header, so you can see when a request was answered by a model you did not ask for.',
  },
];

export default function AboutPage() {
  return (
    <GatewayShell width="narrow">
      <div className="py-14 sm:py-20">
        {/* ------------------------------------------------------- heading */}
        <header className="mb-14">
          <p
            className="text-[11px] font-mono uppercase tracking-wider mb-3"
            style={{ color: 'var(--accent)' }}
          >
            About
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight mb-5">
            A gateway in front of every model
          </h1>
          <p
            className="text-sm sm:text-base leading-relaxed max-w-[62ch]"
            style={{ color: 'var(--text-secondary)' }}
          >
            Aether is an AI gateway. You create an API key, point your own
            application at <code className="font-mono text-[13px]">POST /api/v1/chat/completions</code>,
            and the gateway handles everything between your code and the provider
            that serves the call.
          </p>
        </header>

        {/* -------------------------------------------------- what it does */}
        <section className="mb-16">
          <h2 className="font-display text-xl sm:text-2xl font-semibold tracking-tight mb-4">
            What the gateway does
          </h2>
          <div
            className="space-y-4 text-[15px] leading-relaxed"
            style={{ color: 'var(--text-secondary)' }}
          >
            <p>
              Model providers disagree about nearly everything: endpoint
              shapes, model names, rate limits, failure modes, and the way they
              report token counts. An application written against one of them
              needs work before it can talk to a second, and it needs work again
              whenever that first provider changes its lineup.
            </p>
            <p>
              The gateway puts one contract in front of all of that. The request
              body is the OpenAI body. The response body is the OpenAI response.
              The model ids are the ones Aether publishes, which means the id in
              your code stays valid when the backend behind it moves.
            </p>
            <p>
              What comes back is also the provider&apos;s own output, generated
              automatically. It can be wrong. Review it before you rely on it.
            </p>
          </div>
        </section>

        {/* ---------------------------------------------------- the pipeline */}
        <section className="mb-16">
          <h2 className="font-display text-xl sm:text-2xl font-semibold tracking-tight mb-2">
            What happens to a request
          </h2>
          <p
            className="text-[15px] leading-relaxed mb-7 max-w-[62ch]"
            style={{ color: 'var(--text-secondary)' }}
          >
            Five steps, in this order, on every call.
          </p>

          <ol className="space-y-3">
            {PIPELINE.map((item) => {
              const Icon = item.icon;
              return (
                <li
                  key={item.step}
                  className="aether-card p-5 sm:p-6 flex gap-4"
                >
                  <div className="shrink-0">
                    <Icon
                      className="w-5 h-5"
                      style={{ color: 'var(--accent)' }}
                      aria-hidden="true"
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-2.5 mb-1.5">
                      <span
                        className="font-mono text-[11px] tabular-nums"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {item.step}
                      </span>
                      <h3 className="font-display text-[15px] font-semibold">
                        {item.title}
                      </h3>
                    </div>
                    <p
                      className="text-[14px] leading-relaxed"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {item.body}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>

        {/* ------------------------------------------------------- failover */}
        <section className="mb-16">
          <h2 className="font-display text-xl sm:text-2xl font-semibold tracking-tight mb-4">
            When a backend fails
          </h2>
          <p
            className="text-[15px] leading-relaxed mb-6 max-w-[62ch]"
            style={{ color: 'var(--text-secondary)' }}
          >
            Providers go down and rate limits land at the busiest hours. The
            gateway absorbs that inside the same request.
          </p>
          <ul className="space-y-3">
            {FAILOVER.map((item) => (
              <li key={item} className="flex items-start gap-3">
                <Radar
                  className="w-4 h-4 mt-1 shrink-0"
                  style={{ color: 'var(--accent)' }}
                  aria-hidden="true"
                />
                <span
                  className="text-[14.5px] leading-relaxed"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {item}
                </span>
              </li>
            ))}
          </ul>
        </section>

        {/* ------------------------------------------------------ principles */}
        <section className="mb-16">
          <h2 className="font-display text-xl sm:text-2xl font-semibold tracking-tight mb-6">
            How we build it
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {PRINCIPLES.map((item) => (
              <div key={item.title} className="aether-card p-5">
                <h3 className="font-display text-[14.5px] font-semibold mb-1.5">
                  {item.title}
                </h3>
                <p
                  className="text-[13.5px] leading-relaxed"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {item.body}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* ------------------------------------------------------------ cta */}
        <div
          className="rounded-2xl border p-7 sm:p-9 flex flex-col sm:flex-row sm:items-center gap-6"
          style={{
            borderColor: 'color-mix(in srgb, var(--accent) 22%, var(--border-color))',
            background: 'linear-gradient(160deg, var(--accent-subtle), transparent 62%)',
          }}
        >
          <div className="flex-1">
            <h2 className="font-display text-lg font-semibold tracking-tight mb-2">
              Send one request and see it work
            </h2>
            <p
              className="text-sm leading-relaxed"
              style={{ color: 'var(--text-secondary)' }}
            >
              The free plan covers ten million tokens at sign-up and a million
              a day, with no card.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/playground"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 hover:brightness-110"
              style={{
                background: 'var(--accent)',
                color: 'var(--accent-contrast)',
                boxShadow: '0 8px 24px -8px rgba(0, 102, 255, 0.7)',
              }}
            >
              Open the playground
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
            <Link
              href="/contact"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-medium transition-all duration-200"
              style={{ borderColor: 'var(--border-color)', color: 'var(--text-primary)' }}
            >
              Contact us
            </Link>
          </div>
        </div>
      </div>
    </GatewayShell>
  );
}
