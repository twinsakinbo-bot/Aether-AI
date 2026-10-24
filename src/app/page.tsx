import Link from 'next/link';
import {
  ArrowRight,
  ArrowUpRight,
  Boxes,
  Check,
  Gauge,
  KeyRound,
  Layers,
  Route,
  Terminal,
} from 'lucide-react';
import { GatewayShell } from '@/components/site/GatewayShell';
import { CodeTabs, type CodeTab } from '@/components/site/CodeTabs';
import { Logo } from '@/components/ui/Logo';
import { listCatalog } from '@/lib/gateway/catalog';
import { listProviders } from '@/lib/gateway/providers';
import { PLANS as PLAN_CATALOG } from '@/lib/billing/plans';
import { SITE_URL } from '@/lib/config/site';

export const dynamic = 'force-dynamic';

/**
 * The landing page for Aether.
 *
 * Aether is a gateway, not a chat app. The page is written for the person
 * who is about to point their own code at it, so it leads with the endpoint
 * and a request you can copy, then explains the three things that make the
 * gateway worth using: a catalogue pulled live from the providers, ids we own
 * so a model can move backend without breaking anyone's code, and failover
 * that happens inside a single request.
 *
 * Every number on this page comes from the code. The plan ceilings are the
 * ones in `lib/gateway/usage.ts`, the model ids are the ones the catalogue
 * actually publishes, and the provider list is the seeded registry.
 */

// SITE_URL is now imported from @/lib/config/site

/**
 * The steps a request takes.
 *
 * The backends are not named. The suppliers behind the gateway are the
 * operator's business, and a page that names them tells a competitor where to
 * buy and tells a visitor where to route around the gateway. The model id is
 * the whole contract.
 */
const FLOW = [
  {
    title: 'Your app',
    body: 'Any OpenAI client. Change the base URL and the key, and the request body stays exactly as it was.',
  },
  {
    title: 'Aether',
    body: 'The key is checked, the monthly token allowance is checked, and the published model id is resolved to a backend. The usage is recorded either way.',
  },
  {
    title: 'The model',
    body: 'The model you asked for answers, on a backend chosen for you. If that one cannot serve the request, another one does, inside the same call.',
  },
];

/** The order the router tries candidates in. */
const FAILOVER = [
  { n: '01', text: 'The model you asked for, on the backend that serves it.' },
  { n: '02', text: 'The same model on a different backend.' },
  { n: '03', text: 'Another model of the same tier.' },
];

/**
 * How provider listings collapse onto the ids we publish.
 *
 * Both rows are the same model as two different suppliers list it, and both
 * reduce to the same canonical signature. The suppliers are not named. The
 * model vendor is in the id, and that is public knowledge, but where the
 * model is bought from is not.
 */
const ID_MAP = [
  { upstream: 'meta-llama/llama-3.3-70b-instruct:free' },
  { upstream: 'llama-3.3-70b-versatile' },
];

const REQUEST_TABS: CodeTab[] = [
  {
    id: 'curl',
    label: 'curl',
    code: `curl ${SITE_URL}/api/v1/chat/completions \\
  -H "Authorization: Bearer aether_live_..." \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "aether-llama-3-3-70b",
    "messages": [
      { "role": "user", "content": "What is a rate limiter?" }
    ]
  }'`,
  },
  {
    id: 'node',
    label: 'Node',
    code: `import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "${SITE_URL}/api/v1",
  apiKey: process.env.AETHER_API_KEY,
});

const completion = await client.chat.completions.create({
  model: "aether-llama-3-3-70b",
  messages: [{ role: "user", content: "What is a rate limiter?" }],
});`,
  },
  {
    id: 'python',
    label: 'Python',
    code: `import os
from openai import OpenAI

client = OpenAI(
    base_url="${SITE_URL}/api/v1",
    api_key=os.environ["AETHER_API_KEY"],
)

completion = client.chat.completions.create(
    model="aether-llama-3-3-70b",
    messages=[{"role": "user", "content": "What is a rate limiter?"}],
)`,
  },
];

const RESPONSE = `{
  "id": "aether-2f3c",
  "object": "chat.completion",
  "model": "aether-llama-3-3-70b",
  "choices": [{
    "index": 0,
    "message": {
      "role": "assistant",
      "content": "A counter per key that resets after a window."
    },
    "finish_reason": "stop"
  }],
  "usage": {
    "prompt_tokens": 18,
    "completion_tokens": 12,
    "total_tokens": 30
  }
}`;

/** The rules the automatic picker follows. */
const AUTO_RULES = [
  {
    icon: Boxes,
    text: 'The request carries an image, so a model with vision answers it.',
  },
  {
    icon: Gauge,
    text: 'The request asks for a reasoning budget, so a model in the reasoning tier answers it.',
  },
  {
    icon: Layers,
    text: 'Neither, so a balanced model answers it, and the cheapest one in that tier wins.',
  },
];

export default async function LandingPage() {
  // The catalogue lives in the database, so the count is read at request time.
  // When the database cannot be reached the page still renders, it just does
  // not claim a number it cannot verify.
  let catalogueCount: number | null = null;
  let providerCount: number | null = null;

  try {
    const [catalogue, providers] = await Promise.all([listCatalog(), listProviders()]);
    catalogueCount = catalogue.length;
    providerCount = providers.filter((p) => p.isEnabled).length;
  } catch {
    catalogueCount = null;
  }

  const freePlan = PLAN_CATALOG[0];

  const stats = [
    // The count is enough. Naming them would tell a competitor where to buy.
    { k: 'Backends', v: providerCount === null ? 'live' : String(providerCount) },
    // A count of zero means the catalogue has not been synced yet, so the
    // page says the list is live rather than claiming an empty catalogue.
    { k: 'Models', v: catalogueCount ? String(catalogueCount) : 'live' },
    { k: 'Free tokens / month', v: (freePlan.monthlyTokens ?? 0).toLocaleString('en-US') },
    { k: 'Plans', v: String(PLAN_CATALOG.length) },
  ];

  return (
    <GatewayShell width="wide">
      {/* ------------------------------------------------------------ HERO */}
      <section className="relative overflow-hidden pt-14 sm:pt-20 pb-16 sm:pb-24">
        <div className="aether-grid absolute inset-0 -z-10" aria-hidden="true" />

        <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* headline block */}
          <div className="lg:col-span-5">
            <div
              className="inline-flex items-center gap-2 px-2.5 py-1 mb-6 text-[11px] font-mono rounded-md border"
              style={{
                borderColor: 'color-mix(in srgb, var(--accent) 30%, transparent)',
                background: 'var(--accent-subtle)',
                color: 'var(--accent)',
              }}
            >
              <span
                className="w-1.5 h-1.5 rounded-full animate-glow"
                style={{ background: 'var(--accent)' }}
              />
              OpenAI-compatible API
            </div>

            <h1
              className="font-display text-[2.15rem] sm:text-[3.1rem] lg:text-[3.4rem] font-semibold leading-[1.03] mb-6"
              style={{ animation: 'fade-up 0.5s cubic-bezier(0.16,1,0.3,1) both' }}
            >
              One API for
              <br />
              <span className="aether-gradient-text">every model.</span>
            </h1>

            <p
              className="text-[15px] sm:text-[17px] leading-relaxed max-w-[46ch] mb-8"
              style={{
                color: 'var(--text-secondary)',
                animation: 'fade-up 0.5s cubic-bezier(0.16,1,0.3,1) 0.06s both',
              }}
            >
              Aether is an AI gateway. Point your OpenAI client at one base URL
              and one key, and every request is routed to a backend that can
              serve it. When a backend rate-limits you or returns a server error,
              the gateway moves to the next one inside the same request.
            </p>

            <div
              className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3"
              style={{ animation: 'fade-up 0.5s cubic-bezier(0.16,1,0.3,1) 0.12s both' }}
            >
              <Link href="/login?mode=signup" className="btn btn-primary btn-lg">
                Get started
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
              <Link href="/docs" className="btn btn-ghost btn-lg">
                <Terminal className="w-4 h-4" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
                Read the docs
              </Link>
            </div>

            <dl
              className="grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-4 mt-10"
              style={{ animation: 'fade-up 0.5s cubic-bezier(0.16,1,0.3,1) 0.18s both' }}
            >
              {stats.map((s) => (
                <div key={s.k} className="min-w-0">
                  <dt
                    className="text-[10px] font-mono uppercase tracking-wider mb-1 truncate"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {s.k}
                  </dt>
                  <dd className="font-display text-lg font-semibold tabular-nums">{s.v}</dd>
                </div>
              ))}
            </dl>
          </div>

          {/* the product surface */}
          <div
            className="lg:col-span-7 min-w-0 relative"
            style={{ animation: 'fade-up 0.6s cubic-bezier(0.16,1,0.3,1) 0.22s both' }}
          >
            <div
              className="absolute -inset-10 -z-10 pointer-events-none"
              aria-hidden="true"
              style={{
                background:
                  'radial-gradient(60% 55% at 50% 45%, color-mix(in srgb, var(--accent) 20%, transparent), transparent 70%)',
                filter: 'blur(48px)',
              }}
            />
            <CodeTabs
              tabs={REQUEST_TABS}
              endpoint="POST /api/v1/chat/completions"
              response={RESPONSE}
              responseMeta="200 · x-aether-substitute: 0"
            />
          </div>
        </div>
      </section>

      {/* --------------------------------------------------- 01 REQUEST PATH */}
      <section
        id="request-path"
        aria-labelledby="path-heading"
        className="relative border-y"
        style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
      >
        <div className="py-20 sm:py-28">
          <div className="grid lg:grid-cols-2 gap-12 lg:gap-16">
            <div>
              <Eyebrow n="01" label="Request path" />
              <h2
                id="path-heading"
                className="font-display text-2xl sm:text-3xl font-semibold tracking-tight mt-4 mb-5"
              >
                What happens to a request
              </h2>
              <p
                className="text-[15px] leading-relaxed mb-9 max-w-[56ch]"
                style={{ color: 'var(--text-secondary)' }}
              >
                The body you send is the body OpenAI expects. Aether adds the
                routing, the metering, and the retry.
              </p>

              <ol className="space-y-7">
                {FLOW.map((step, index) => (
                  <li key={step.title} className="flex gap-4">
                    <span
                      className="shrink-0 w-7 h-7 rounded-lg flex items-center justify-center text-[11px] font-mono tabular-nums"
                      style={{
                        background: 'var(--accent-subtle)',
                        color: 'var(--accent)',
                      }}
                    >
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-[15px] font-semibold mb-1.5">{step.title}</h3>
                      <p
                        className="text-[14px] leading-relaxed max-w-[52ch]"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {step.body}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>

              <div className="mt-9 flex flex-wrap gap-2">
                {[
                  { name: 'Streaming', role: 'primary' },
                  { name: 'Tool calling', role: 'failover' },
                  { name: 'Vision', role: 'failover' },
                  { name: 'Reasoning', role: 'failover' },
                  { name: 'Automatic routing', role: 'failover' },
                ].map((backend) => (
                  <span
                    key={backend.name}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-mono rounded-md border"
                    style={{
                      color: 'var(--text-secondary)',
                      borderColor: 'var(--border-color)',
                      background: 'var(--bg-main)',
                    }}
                  >
                    {backend.role === 'primary' ? (
                      <span
                        className="w-1.5 h-1.5 rounded-full"
                        style={{ background: 'var(--accent)' }}
                      />
                    ) : (
                      <span
                        className="w-1.5 h-1.5 rounded-full"
                        style={{ background: 'var(--text-muted)' }}
                      />
                    )}
                    {backend.name}
                  </span>
                ))}
              </div>
              <p className="mt-3 text-[12px] font-mono" style={{ color: 'var(--text-muted)' }}>
                Backends are added from the admin dashboard, no redeploy.
              </p>
            </div>

            {/* the failover ladder */}
            <div className="lg:pt-2">
              <div
                className="rounded-2xl border p-5 sm:p-6"
                style={{
                  borderColor: 'var(--border-color)',
                  background: 'var(--bg-main)',
                  boxShadow:
                    '0 24px 48px -32px rgba(0, 0, 0, 0.5), inset 0 1px 0 0 color-mix(in srgb, var(--text-primary) 6%, transparent)',
                }}
              >
                <div
                  className="flex items-center gap-2 mb-5 text-[10px] font-mono uppercase tracking-wider"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <Route className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
                  failover order
                </div>

                <ol className="space-y-2">
                  {FAILOVER.map((step) => (
                    <li
                      key={step.n}
                      className="flex items-start gap-3 px-3 py-3 rounded-lg border"
                      style={{
                        borderColor: 'var(--border-color)',
                        background: 'var(--bg-surface)',
                      }}
                    >
                      <span
                        className="text-[11px] font-mono tabular-nums shrink-0 pt-0.5"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {step.n}
                      </span>
                      <span className="text-[13.5px] leading-relaxed">{step.text}</span>
                    </li>
                  ))}
                </ol>

                <p
                  className="mt-5 text-[12.5px] leading-relaxed"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  A 429 or a 5xx moves to the next candidate. A 400 or a 401 comes
                  back straight away, because a rejected request cannot succeed on a
                  retry. When a different model ends up serving the request, the{' '}
                  <code className="font-mono text-[12px]">x-aether-substitute</code>{' '}
                  header is set to <code className="font-mono text-[12px]">1</code>.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ---------------------------------------------------- 02 CATALOGUE */}
      <section id="catalogue" aria-labelledby="catalogue-heading" className="relative">
        <div className="py-20 sm:py-28">
          <div className="grid lg:grid-cols-2 gap-12 lg:gap-16 items-start">
            <div>
              <Eyebrow n="02" label="The catalogue" />
              <h2
                id="catalogue-heading"
                className="font-display text-2xl sm:text-3xl font-semibold tracking-tight mt-4 mb-5"
              >
                A catalogue pulled from the providers
              </h2>
              <p
                className="text-[15px] leading-relaxed mb-5 max-w-[56ch]"
                style={{ color: 'var(--text-secondary)' }}
              >
                The model list is fetched from the providers at runtime, not written
                by hand. A model that two backends serve appears once, because the
                catalogue collapses every provider listing onto a canonical
                signature and keeps the entry from the highest-priority provider.
              </p>
              <p
                className="text-[15px] leading-relaxed mb-8 max-w-[56ch]"
                style={{ color: 'var(--text-secondary)' }}
              >
                Every entry is published under an id we own. Pin{' '}
                <code className="font-mono text-[13.5px]">aether-llama-3-3-70b</code>{' '}
                in your code and we can move that model to a different backend later
                without breaking you.
              </p>

              <div className="flex flex-wrap items-center gap-3">
                <Link
                  href="/models"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-all duration-200"
                  style={{
                    background: 'var(--accent)',
                    color: 'var(--accent-contrast)',
                    boxShadow: '0 8px 24px -8px rgba(0, 102, 255, 0.7)',
                  }}
                >
                  Browse the catalogue
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/playground"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-medium transition-all duration-200"
                  style={{ borderColor: 'var(--border-color)', color: 'var(--text-primary)' }}
                >
                  Try it in the playground
                </Link>
              </div>
            </div>

            {/* the id map */}
            <div
              className="rounded-2xl border p-5 sm:p-6"
              style={{
                borderColor: 'var(--border-color)',
                background: 'var(--bg-surface)',
                boxShadow:
                  '0 24px 48px -32px rgba(0, 0, 0, 0.45), inset 0 1px 0 0 color-mix(in srgb, var(--text-primary) 6%, transparent)',
              }}
            >
              <div
                className="flex items-center gap-2 mb-5 text-[10px] font-mono uppercase tracking-wider"
                style={{ color: 'var(--text-muted)' }}
              >
                <KeyRound className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
                two listings, one published id
              </div>

              <div className="space-y-2 font-mono text-[12px] sm:text-[12.5px]">
                {ID_MAP.map((row) => (
                  <div
                    key={row.upstream}
                    className="rounded-xl border overflow-hidden"
                    style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}
                  >
                    <div
                      className="px-3.5 py-2 border-b"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <span style={{ color: 'var(--text-muted)' }}>listed as</span>
                      <span className="mx-2" style={{ color: 'var(--text-muted)' }}>
                        →
                      </span>
                      <span className="break-all" style={{ color: 'var(--text-secondary)' }}>
                        {row.upstream}
                      </span>
                    </div>
                    <div className="px-3.5 py-2.5">
                      <span className="break-all" style={{ color: 'var(--accent)' }}>
                        aether-llama-3-3-70b
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <p
                className="mt-5 text-[12.5px] leading-relaxed"
                style={{ color: 'var(--text-secondary)' }}
              >
                Both rows are real listings. The vendor prefix, the price tag,
                and the serving suffix are stripped, so the two reduce to the same
                signature and the catalogue keeps one entry for them.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------ 03 AUTO ROUTING */}
      <section
        id="auto-routing"
        aria-labelledby="auto-heading"
        className="relative border-y"
        style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
      >
        <div className="py-20 sm:py-28">
          <div className="grid lg:grid-cols-2 gap-12 lg:gap-16 items-start">
            <div>
              <Eyebrow n="03" label="Automatic routing" />
              <h2
                id="auto-heading"
                className="font-display text-2xl sm:text-3xl font-semibold tracking-tight mt-4 mb-5"
              >
                Let the gateway pick
              </h2>
              <p
                className="text-[15px] leading-relaxed mb-7 max-w-[56ch]"
                style={{ color: 'var(--text-secondary)' }}
              >
                Send <code className="font-mono text-[13.5px]">auto</code> as the
                model and the gateway chooses from what the request contains. Three
                signals are enough to make that decision.
              </p>

              <ul className="space-y-4">
                {AUTO_RULES.map((rule) => {
                  const Icon = rule.icon;
                  return (
                    <li key={rule.text} className="flex items-start gap-3">
                      <span
                        className="shrink-0 w-8 h-8 rounded-lg flex items-center justify-center"
                        style={{ background: 'var(--accent-subtle)' }}
                      >
                        <Icon
                          className="w-4 h-4"
                          style={{ color: 'var(--accent)' }}
                          aria-hidden="true"
                        />
                      </span>
                      <span
                        className="text-[14.5px] leading-relaxed pt-1.5 max-w-[52ch]"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {rule.text}
                      </span>
                    </li>
                  );
                })}
              </ul>

              <p
                className="mt-6 text-[13.5px] leading-relaxed max-w-[56ch]"
                style={{ color: 'var(--text-muted)' }}
              >
                On the free plan the picker only considers models that cost
                nothing. Pin a specific id whenever you want a specific model.
              </p>
            </div>

            {/* the request body that triggers it */}
            <div
              className="rounded-2xl border p-5 sm:p-6"
              style={{
                borderColor: 'var(--border-color)',
                background: 'var(--bg-main)',
                boxShadow:
                  '0 24px 48px -32px rgba(0, 0, 0, 0.45), inset 0 1px 0 0 color-mix(in srgb, var(--text-primary) 6%, transparent)',
              }}
            >
              <div
                className="flex items-center gap-2 mb-5 text-[10px] font-mono uppercase tracking-wider"
                style={{ color: 'var(--text-muted)' }}
              >
                <Gauge className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
                the same call, one field changed
              </div>

              <pre
                className="text-[12px] sm:text-[13px] leading-[1.7] overflow-x-auto p-4 rounded-xl font-mono border"
                style={{
                  borderColor: 'var(--border-color)',
                  background: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                }}
              >
                <code>{`{
  "model": "auto",
  "messages": [
    {
      "role": "user",
      "content": "What is in this photo?"
    }
  ],
  "reasoning_effort": "low"
}`}</code>
              </pre>

              <p
                className="mt-5 text-[12.5px] leading-relaxed"
                style={{ color: 'var(--text-secondary)' }}
              >
                The response body names the model that answered, so you always know
                which one you are talking to.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------- 04 PRICING */}
      <section id="plans" aria-labelledby="plans-heading" className="relative">
        <div className="py-20 sm:py-28">
          <div className="max-w-2xl mb-10">
            <Eyebrow n="04" label="What it costs" />
            <h2
              id="plans-heading"
              className="font-display text-2xl sm:text-3xl font-semibold tracking-tight mt-4 mb-5"
            >
              A free plan with a real allowance
            </h2>
            <p
              className="text-[15px] leading-relaxed max-w-[56ch]"
              style={{ color: 'var(--text-secondary)' }}
            >
              Ten million tokens when you sign up, and a million tokens a day
              after that. No card, and no trial clock. The free plan reaches
              the models that cost nothing; every paid plan opens the metered
              ones as well.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
            {PLAN_CATALOG.map((plan) => (
              <div
                key={plan.id}
                className="aether-card p-5 flex flex-col"
                style={{ borderRadius: 'var(--radius-2xl)' }}
              >
                <div className="flex items-baseline justify-between gap-3 mb-1">
                  <h3 className="font-display text-[15px] font-semibold">{plan.name}</h3>
                  <span className="font-display text-lg font-semibold tabular-nums">
                    {plan.price === 0 ? '$0' : `$${plan.price}`}
                    <span className="text-[12px] font-sans font-normal" style={{ color: 'var(--text-muted)' }}>
                      /mo
                    </span>
                  </span>
                </div>
                <p className="text-[12.5px] font-mono" style={{ color: 'var(--text-muted)' }}>
                  {plan.monthlyTokens === null
                    ? 'Unlimited tokens'
                    : `${plan.monthlyTokens.toLocaleString('en-US')} tokens a month`}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-6 grid sm:grid-cols-3 gap-3">
            <div className="aether-card p-5" style={{ borderRadius: 'var(--radius-2xl)' }}>
              <p className="text-[11px] font-mono uppercase tracking-wider mb-1" style={{ color: 'var(--accent)' }}>
                Telegram Verification
              </p>
              <h3 className="font-display text-[15px] font-semibold mb-1">+50,000,000 bonus tokens</h3>
              <p className="text-[12.5px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                Verify your Telegram handle in the dashboard to unlock fifty million reserve tokens for free-tier models.
              </p>
            </div>
            <div className="aether-card p-5" style={{ borderRadius: 'var(--radius-2xl)' }}>
              <p className="text-[11px] font-mono uppercase tracking-wider mb-1" style={{ color: 'var(--accent)' }}>
                Developer Referrals
              </p>
              <h3 className="font-display text-[15px] font-semibold mb-1">+5,000,000 tokens each</h3>
              <p className="text-[12.5px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                Share your referral code with another developer and both accounts receive five million reserve tokens.
              </p>
            </div>
            <div className="aether-card p-5" style={{ borderRadius: 'var(--radius-2xl)' }}>
              <p className="text-[11px] font-mono uppercase tracking-wider mb-1" style={{ color: 'var(--accent)' }}>
                Pay-As-You-Go Wallet
              </p>
              <h3 className="font-display text-[15px] font-semibold mb-1">$1 = 5,000,000 tokens</h3>
              <p className="text-[12.5px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                Top up your wallet at any time. Wallet credit never expires and kicks in automatically when plan tokens finish.
              </p>
            </div>
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              href="/pricing"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-medium transition-all duration-200"
              style={{ borderColor: 'var(--border-color)', color: 'var(--text-primary)' }}
            >
              See the full plans
              <ArrowUpRight className="w-4 h-4" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
            </Link>
            <Link
              href="/dashboard/wallet"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-all duration-200"
              style={{ background: 'var(--accent-subtle)', color: 'var(--accent)' }}
            >
              Wallet &amp; 50M Telegram bonus
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------- FINAL CTA */}
      <section className="reveal pb-24 sm:pb-32">
        <div
          className="relative overflow-hidden rounded-2xl border p-8 sm:p-12"
          style={{
            borderColor: 'color-mix(in srgb, var(--accent) 22%, var(--border-color))',
            background: 'linear-gradient(160deg, var(--accent-subtle), transparent 62%)',
          }}
        >
          <div className="max-w-xl">
            <Logo size="sm" />
            <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight mt-5 mb-4">
              Point it at your app
            </h2>
            <p
              className="text-[15px] leading-relaxed mb-8 max-w-[52ch]"
              style={{ color: 'var(--text-secondary)' }}
            >
              Create a key, change the base URL, and the rest of your code stays
              where it is. A key looks like{' '}
              <code className="font-mono text-[13.5px]">aether_live_…</code> and can
              be revoked from your dashboard at any time.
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
                Get started
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
              <Link
                href="/docs"
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl border text-sm font-medium transition-all duration-200"
                style={{ borderColor: 'var(--border-color)', color: 'var(--text-primary)' }}
              >
                <Check className="w-4 h-4" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
                Read the docs first
              </Link>
            </div>
          </div>
        </div>
      </section>
    </GatewayShell>
  );
}

/** The numbered section label used through the page. */
function Eyebrow({ n, label }: { n: string; label: string }) {
  return (
    <p className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-wider">
      <span style={{ color: 'var(--text-muted)' }}>{n}</span>
      <span style={{ color: 'var(--text-muted)' }}>/</span>
      <span style={{ color: 'var(--accent)' }}>{label}</span>
    </p>
  );
}
