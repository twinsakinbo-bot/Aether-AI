import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Check, Plus } from 'lucide-react';
import { GatewayShell } from '@/components/site/GatewayShell';

export const metadata: Metadata = {
  title: 'Pricing',
  description:
    'Aether plans are a monthly token and request allowance. The free plan covers 1,000,000 tokens and 1,000 requests a month, with no card required.',
};

/**
 * The pricing page.
 *
 * The numbers come from the limits the gateway actually enforces, which live
 * in `lib/gateway/usage.ts`. The free plan there is one million tokens and a
 * thousand requests a month, and that is the number shown here.
 *
 * Everything on this page is about the allowance. The endpoint, the model
 * ids, the routing rules, and the failover are the same on all three plans,
 * so the table says so rather than inventing differences that are not in the
 * code.
 */

interface Plan {
  id: string;
  name: string;
  price: number;
  tokens: number;
  requests: number;
  summary: string;
  includes: string[];
  featured?: boolean;
}

const PLANS: Plan[] = [
  {
    id: 'free',
    name: 'Free',
    price: 0,
    tokens: 1_000_000,
    requests: 1_000,
    summary: 'For a side project, or for finding out whether the gateway fits.',
    includes: [
      'Every free model in the catalogue',
      'Automatic routing with "auto"',
      'Failover to the next backend',
      'An API key you can revoke',
    ],
  },
  {
    id: 'pro',
    name: 'Pro',
    price: 20,
    tokens: 10_000_000,
    requests: 50_000,
    summary: 'For an app that sends LLM calls every day.',
    includes: [
      'Everything in the Free plan',
      'Your base URL, your key, and your model ids stay the same',
    ],
    featured: true,
  },
  {
    id: 'team',
    name: 'Team',
    price: 40,
    tokens: 50_000_000,
    requests: 500_000,
    summary: 'For a product that has outgrown the free allowance.',
    includes: [
      'Everything in the Pro plan',
      'Fifty times the token allowance of the Free plan',
    ],
  },
];

const COMPARISON: { label: string; values: string[] }[] = [
  {
    label: 'Price per month',
    values: ['$0', '$20', '$40'],
  },
  {
    label: 'Token allowance',
    values: ['1,000,000', '10,000,000', '50,000,000'],
  },
  {
    label: 'Request allowance',
    values: ['1,000', '50,000', '500,000'],
  },
  {
    label: 'Free models',
    values: ['Included', 'Included', 'Included'],
  },
  {
    label: 'Metered models',
    values: ['Not included', 'Included', 'Included'],
  },
  {
    label: 'Automatic routing with "auto"',
    values: ['Included', 'Included', 'Included'],
  },
  {
    label: 'Failover to the next backend',
    values: ['Included', 'Included', 'Included'],
  },
  {
    label: 'A log of every call and the backend that served it',
    values: ['Included', 'Included', 'Included'],
  },
];

const FAQ: { q: string; a: string }[] = [
  {
    q: 'What counts against the allowance?',
    a: 'Tokens and requests. Tokens are the number the provider reports for the call, the prompt plus the completion, and not an estimate. Requests are the calls that reached a backend. Both are counted per account and reset on the first of the month in UTC.',
  },
  {
    q: 'What happens when the allowance is used up?',
    a: 'The next request is refused with a 402 before it is sent to any provider, and the error body carries the remaining balance for the period so your client can back off instead of guessing.',
  },
  {
    q: 'Do I need a card for the free plan?',
    a: 'No. There is no card and no trial period. The free allowance resets every month, and the account stays on the free plan until you change it.',
  },
  {
    q: 'Which models can the free plan call?',
    a: 'The free ones. The catalogue marks every model with the price its own provider charges, and the free plan reaches the models priced at nothing. Asking for a metered model on the free plan is refused with a 402 before it reaches a provider, and the same request on Pro or Team goes through.',
  },
  {
    q: 'Do I pay the per-model price on top of the plan?',
    a: 'No. The plan price is the price. Each model in the catalogue carries the price its own provider charges, and that is there so you can choose a model on cost. It is not added to your bill.',
  },
  {
    q: 'What happens if a backend fails while I am calling?',
    a: 'The gateway moves to the next backend that serves the same model, inside the same request, and your code receives a normal response. If a different model ends up answering, the x-aether-substitute header is set to 1.',
  },
  {
    q: 'Can I change plan later?',
    a: 'Yes. Plans are changed from Billing once you are signed in. The allowance that applies to a request is the one on your plan at the time the request is made.',
  },
];

export default function PricingPage() {
  return (
    <GatewayShell width="wide">
      <div className="pt-14 sm:pt-20 pb-24 sm:pb-32">
        {/* ------------------------------------------------------- heading */}
        <div className="max-w-2xl">
          <p
            className="text-[11px] font-mono uppercase tracking-wider mb-4"
            style={{ color: 'var(--accent)' }}
          >
            Pricing
          </p>
          <h1 className="font-display text-[2.1rem] sm:text-[2.9rem] font-semibold tracking-tight leading-[1.05] mb-5">
            One million tokens free
          </h1>
          <p
            className="text-[15px] sm:text-[17px] leading-relaxed max-w-[58ch]"
            style={{ color: 'var(--text-secondary)' }}
          >
            That is the whole free plan: 1,000,000 tokens and 1,000 requests a
            month, with no card. The paid plans raise the allowance and change
            nothing about the API. Your base URL, your key, and your model ids
            are the same on all three.
          </p>
        </div>

        {/* ---------------------------------------------------- plan cards */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 mt-14">
          {PLANS.map((plan) => (
            <div
              key={plan.id}
              className="relative flex flex-col rounded-2xl border p-6"
              style={{
                borderColor: plan.featured
                  ? 'color-mix(in srgb, var(--accent) 45%, var(--border-color))'
                  : 'var(--border-color)',
                background: 'var(--bg-surface)',
                boxShadow: plan.featured
                  ? '0 32px 64px -40px rgba(0, 102, 255, 0.55), inset 0 1px 0 0 color-mix(in srgb, var(--text-primary) 8%, transparent)'
                  : '0 16px 40px -32px rgba(0, 0, 0, 0.4), inset 0 1px 0 0 color-mix(in srgb, var(--text-primary) 6%, transparent)',
              }}
            >
              {plan.featured ? (
                <span
                  className="absolute -top-2.5 left-6 px-2 py-0.5 text-[10px] font-mono uppercase tracking-wider rounded-full"
                  style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                >
                  Most picked
                </span>
              ) : null}

              <h2 className="font-display text-[17px] font-semibold mb-2">{plan.name}</h2>
              <p
                className="text-[13px] leading-relaxed mb-6 max-w-[40ch]"
                style={{ color: 'var(--text-secondary)' }}
              >
                {plan.summary}
              </p>

              <div className="flex items-baseline gap-1.5 mb-1">
                <span className="font-display text-[2.4rem] font-semibold leading-none tabular-nums">
                  ${plan.price}
                </span>
                <span className="text-[13px]" style={{ color: 'var(--text-muted)' }}>
                  /month
                </span>
              </div>
              <p
                className="text-[12px] font-mono mb-7"
                style={{ color: 'var(--text-muted)' }}
              >
                {plan.tokens.toLocaleString('en-US')} tokens a month
              </p>

              <dl className="grid grid-cols-2 gap-3 mb-7">
                <div
                  className="rounded-xl border px-3 py-2.5"
                  style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}
                >
                  <dt
                    className="text-[10px] font-mono uppercase tracking-wider mb-1"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Tokens
                  </dt>
                  <dd className="font-display text-[15px] font-semibold tabular-nums">
                    {plan.tokens.toLocaleString('en-US')}
                  </dd>
                </div>
                <div
                  className="rounded-xl border px-3 py-2.5"
                  style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}
                >
                  <dt
                    className="text-[10px] font-mono uppercase tracking-wider mb-1"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Requests
                  </dt>
                  <dd className="font-display text-[15px] font-semibold tabular-nums">
                    {plan.requests.toLocaleString('en-US')}
                  </dd>
                </div>
              </dl>

              <ul className="space-y-2.5 mb-8 flex-1">
                {plan.includes.map((item) => (
                  <li key={item} className="flex items-start gap-2.5 text-[13px] leading-relaxed">
                    <Check
                      className="w-4 h-4 mt-0.5 shrink-0"
                      style={{ color: 'var(--accent)' }}
                      aria-hidden="true"
                    />
                    <span style={{ color: 'var(--text-secondary)' }}>{item}</span>
                  </li>
                ))}
              </ul>

              <Link
                href="/login?mode=signup"
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-all duration-200"
                style={
                  plan.featured
                    ? {
                        background: 'var(--accent)',
                        color: 'var(--accent-contrast)',
                        boxShadow: '0 8px 24px -8px rgba(0, 102, 255, 0.7)',
                      }
                    : {
                        border: '1px solid var(--border-color)',
                        color: 'var(--text-primary)',
                      }
                }
              >
                {plan.price === 0 ? 'Start free' : `Choose ${plan.name}`}
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>
          ))}
        </div>

        <p className="mt-5 text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
          Paid plans are picked from Billing after you sign in. Nothing is charged
          before you choose one.
        </p>

        {/* --------------------------------------------------- comparison */}
        <section aria-labelledby="comparison-heading" className="mt-20 sm:mt-24">
          <div className="max-w-2xl mb-8">
            <h2
              id="comparison-heading"
              className="font-display text-2xl sm:text-3xl font-semibold tracking-tight mb-4"
            >
              What each plan allows
            </h2>
            <p className="text-[15px] leading-relaxed max-w-[56ch]" style={{ color: 'var(--text-secondary)' }}>
              The allowance changes between plans. Everything else about the
              gateway is the same on all three.
            </p>
          </div>

          <div
            className="rounded-2xl border overflow-hidden"
            style={{
              borderColor: 'var(--border-color)',
              background: 'var(--bg-surface)',
              boxShadow:
                '0 16px 40px -32px rgba(0, 0, 0, 0.4), inset 0 1px 0 0 color-mix(in srgb, var(--text-primary) 6%, transparent)',
            }}
          >
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[560px]">
                <thead>
                  <tr style={{ background: 'var(--bg-sidebar)' }}>
                    <th
                      className="text-left py-3.5 pl-5 pr-4 font-mono text-[10px] font-normal uppercase tracking-wider"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      Allowance
                    </th>
                    {PLANS.map((plan) => (
                      <th
                        key={plan.id}
                        className="py-3.5 px-4 font-mono text-[10px] font-normal uppercase tracking-wider text-right"
                        style={{
                          color: plan.featured ? 'var(--accent)' : 'var(--text-muted)',
                        }}
                      >
                        {plan.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {COMPARISON.map((row, index) => (
                    <tr
                      key={row.label}
                      style={{
                        borderTop: '1px solid var(--border-subtle)',
                        background:
                          index === 0 || index === 1 || index === 2
                            ? 'color-mix(in srgb, var(--accent) 4%, transparent)'
                            : 'transparent',
                      }}
                    >
                      <td
                        className="py-3.5 pl-5 pr-4 text-[13px]"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {row.label}
                      </td>
                      {row.values.map((value, valueIndex) => (
                        <td
                          key={`${row.label}-${valueIndex}`}
                          className="py-3.5 px-4 text-[13px] text-right tabular-nums"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {value}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* ---------------------------------------------------------- faq */}
        <section aria-labelledby="faq-heading" className="mt-20 sm:mt-24">
          <div className="max-w-2xl mb-8">
            <p
              className="text-[11px] font-mono uppercase tracking-wider mb-4"
              style={{ color: 'var(--accent)' }}
            >
              FAQ
            </p>
            <h2
              id="faq-heading"
              className="font-display text-2xl sm:text-3xl font-semibold tracking-tight mb-4"
            >
              What the numbers mean
            </h2>
          </div>

          <div
            className="rounded-2xl border px-5 sm:px-6"
            style={{
              borderColor: 'var(--border-color)',
              background: 'var(--bg-surface)',
              boxShadow:
                '0 16px 40px -32px rgba(0, 0, 0, 0.4), inset 0 1px 0 0 color-mix(in srgb, var(--text-primary) 6%, transparent)',
            }}
          >
            {FAQ.map((item) => (
              <details key={item.q} className="group border-b last:border-b-0" style={{ borderColor: 'var(--border-subtle)' }}>
                <summary className="flex items-start justify-between gap-5 py-4 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                  <span className="text-[14.5px] font-medium leading-relaxed">{item.q}</span>
                  <Plus
                    className="w-4 h-4 shrink-0 mt-0.5 transition-transform duration-200 group-open:rotate-45"
                    style={{ color: 'var(--text-muted)' }}
                    aria-hidden="true"
                  />
                </summary>
                <p
                  className="pb-5 text-[13.5px] leading-relaxed max-w-[68ch]"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {item.a}
                </p>
              </details>
            ))}
          </div>
        </section>

        {/* ---------------------------------------------------------- cta */}
        <section className="mt-20 sm:mt-24">
          <div
            className="relative overflow-hidden rounded-2xl border p-8 sm:p-12"
            style={{
              borderColor: 'color-mix(in srgb, var(--accent) 22%, var(--border-color))',
              background: 'linear-gradient(160deg, var(--accent-subtle), transparent 62%)',
            }}
          >
            <div className="max-w-xl">
              <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight mb-4">
                Create a key and make one call
              </h2>
              <p
                className="text-[15px] leading-relaxed mb-8 max-w-[52ch]"
                style={{ color: 'var(--text-secondary)' }}
              >
                The free allowance is live the moment the account exists. A key
                looks like <code className="font-mono text-[13.5px]">aether_live_…</code>{' '}
                and you can revoke it from the dashboard whenever you want.
              </p>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                <Link
                  href="/login?mode=signup"
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl text-sm font-medium transition-all duration-200 hover:brightness-110"
                  style={{
                    background: 'var(--accent)',
                    color: 'var(--accent-contrast)',
                    boxShadow: '0 10px 28px -10px rgba(0, 102, 255, 0.75)',
                  }}
                >
                  Create a free account
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/docs"
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl border text-sm font-medium transition-all duration-200"
                  style={{ borderColor: 'var(--border-color)', color: 'var(--text-primary)' }}
                >
                  Read the API docs
                </Link>
              </div>
            </div>
          </div>
        </section>
      </div>
    </GatewayShell>
  );
}
