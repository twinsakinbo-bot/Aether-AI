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
  ShieldCheck,
  Sparkles,
  Terminal,
  Wallet,
  Zap,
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
 * The steps a request takes through the gateway.
 */
const FLOW = [
  {
    step: '01',
    title: 'Point your SDK at one endpoint',
    body: 'Keep your existing OpenAI SDK. Swap baseURL and apiKey, and your streaming, tool-calling, and vision payloads work unchanged.',
    code: `baseURL: "${SITE_URL}/api/v1"`,
  },
  {
    step: '02',
    title: 'Issue scoped keys & budgets',
    body: 'Generate keys per app or environment. Each request checks your key, daily allowance, and wallet balance in under 2ms.',
    code: 'Authorization: Bearer aether_live_9f8a...',
  },
  {
    step: '03',
    title: 'Route with automatic failover',
    body: 'Requests resolve to the fastest healthy upstream. If a backend rate-limits or errors, Aether fails over inside the same call.',
    code: 'x-aether-substitute: 0 · 200 OK',
  },
];

/** The order the router tries candidates in. */
const FAILOVER = [
  { n: '01', text: 'The model you asked for, on the highest-priority healthy backend.' },
  { n: '02', text: 'The exact same model on a secondary pooled backend.' },
  { n: '03', text: 'A capability-matched fallback model in the same quality tier.' },
];

/**
 * How provider listings collapse onto the canonical IDs we publish.
 */
const ID_MAP = [
  { upstream: 'meta-llama/llama-3.3-70b-instruct:free' },
  { upstream: 'llama-3.3-70b-versatile' },
];

const REQUEST_TABS: CodeTab[] = [
  {
    id: 'node',
    label: 'typescript',
    code: `import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "${SITE_URL}/api/v1",
  apiKey: process.env.AETHER_API_KEY,
});

const stream = await client.chat.completions.create({
  model: "aether-llama-3-3-70b",
  messages: [{ role: "user", content: "What is a rate limiter?" }],
  stream: true,
});`,
  },
  {
    id: 'python',
    label: 'python',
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
  {
    id: 'curl',
    label: 'curl',
    code: `curl ${SITE_URL}/api/v1/chat/completions \\
  -H "Authorization: Bearer $AETHER_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "aether-llama-3-3-70b",
    "messages": [
      { "role": "user", "content": "What is a rate limiter?" }
    ]
  }'`,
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

const FALLBACK_SHOWCASE_MODELS = [
  {
    slug: 'aether-llama-3-3-70b',
    name: 'Llama 3.3 70B Instruct',
    vendor: 'Meta',
    tier: 'balanced',
    contextWindow: 128000,
    inputPricePerMillion: 0,
    outputPricePerMillion: 0,
    isFree: true,
    capabilities: ['chat', 'tools'],
  },
  {
    slug: 'aether-deepseek-r1',
    name: 'DeepSeek R1 Reasoning',
    vendor: 'DeepSeek',
    tier: 'reasoning',
    contextWindow: 128000,
    inputPricePerMillion: 0.55,
    outputPricePerMillion: 2.19,
    isFree: false,
    capabilities: ['chat', 'reasoning'],
  },
  {
    slug: 'aether-qwen-2-5-coder-32b',
    name: 'Qwen 2.5 Coder 32B',
    vendor: 'Qwen',
    tier: 'quality',
    contextWindow: 128000,
    inputPricePerMillion: 0,
    outputPricePerMillion: 0,
    isFree: true,
    capabilities: ['chat', 'tools'],
  },
  {
    slug: 'aether-gemini-2-5-flash',
    name: 'Gemini 2.5 Flash',
    vendor: 'Google',
    tier: 'fast',
    contextWindow: 1000000,
    inputPricePerMillion: 0.15,
    outputPricePerMillion: 0.6,
    isFree: false,
    capabilities: ['chat', 'vision', 'tools'],
  },
  {
    slug: 'aether-gpt-4o-mini',
    name: 'GPT-4o Mini',
    vendor: 'OpenAI',
    tier: 'fast',
    contextWindow: 128000,
    inputPricePerMillion: 0.15,
    outputPricePerMillion: 0.6,
    isFree: false,
    capabilities: ['chat', 'vision', 'tools'],
  },
  {
    slug: 'aether-claude-3-7-sonnet',
    name: 'Claude 3.7 Sonnet',
    vendor: 'Anthropic',
    tier: 'quality',
    contextWindow: 200000,
    inputPricePerMillion: 3.0,
    outputPricePerMillion: 15.0,
    isFree: false,
    capabilities: ['chat', 'vision', 'tools', 'reasoning'],
  },
];

function formatContext(value: number): string {
  if (value >= 1_000_000) return `${Number((value / 1_000_000).toFixed(1))}M ctx`;
  if (value >= 1_000) return `${Math.round(value / 1_000)}K ctx`;
  return `${value} ctx`;
}

export default async function LandingPage() {
  let catalogueCount: number | null = null;
  let providerCount: number | null = null;
  let featuredModels = FALLBACK_SHOWCASE_MODELS;

  try {
    const [catalogue, providers] = await Promise.all([listCatalog(), listProviders()]);
    catalogueCount = catalogue.length;
    providerCount = providers.filter((p) => p.isEnabled).length;
    if (catalogue.length > 0) {
      featuredModels = catalogue.slice(0, 6).map((m) => ({
        slug: m.slug,
        name: m.displayName,
        vendor: m.vendor || 'Aether',
        tier: m.tier,
        contextWindow: m.contextWindow,
        inputPricePerMillion: m.inputPricePerMillion,
        outputPricePerMillion: m.outputPricePerMillion,
        isFree: m.isFree,
        capabilities: (m.capabilities || '').split(',').filter(Boolean),
      }));
    }
  } catch {
    catalogueCount = null;
  }

  const freePlan = PLAN_CATALOG[0];

  const stats = [
    { k: 'Backends', v: providerCount === null ? 'live' : String(providerCount) },
    { k: 'Models', v: catalogueCount ? String(catalogueCount) : 'live' },
    {
      k: 'Free starter tokens',
      v: `${Math.round((freePlan.signupTokens ?? 10_000_000) / 1_000_000)}M + ${Math.round((freePlan.dailyTokens ?? 1_000_000) / 1_000_000)}M/day`,
    },
    { k: 'Plans', v: String(PLAN_CATALOG.length) },
  ];

  return (
    <GatewayShell width="wide">
      {/* ------------------------------------------------------------ SELORA HERO */}
      <section className="relative overflow-hidden pt-10 sm:pt-16 pb-14 sm:pb-24">
        <div className="aether-grid absolute inset-0 -z-10" aria-hidden="true" />

        {/* Centered Selora Hero Header */}
        <div className="max-w-3xl mx-auto text-center">
          <div
            className="inline-flex items-center gap-2 px-3 py-1 mb-6 text-[11.5px] font-mono rounded-full border"
            style={{
              borderColor: 'color-mix(in srgb, var(--success) 32%, var(--border-color))',
              background: 'var(--success-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--success)' }} />
            <span style={{ color: 'var(--success)' }}>Operational</span>
            <span style={{ color: 'var(--text-muted)' }}>·</span>
            <span style={{ color: 'var(--text-secondary)' }}>OpenAI-compatible API gateway</span>
          </div>

          <h1
            className="font-display text-[2.35rem] sm:text-[3.6rem] lg:text-[4.4rem] font-semibold leading-[1.03] tracking-[-0.035em] mb-5"
            style={{ animation: 'fade-up 0.45s cubic-bezier(0.16,1,0.3,1) both' }}
          >
            One API for
            <br />
            <span className="aether-gradient-text">every frontier model.</span>
          </h1>

          <p
            className="text-[15px] sm:text-[17.5px] leading-relaxed max-w-[54ch] mx-auto mb-8"
            style={{
              color: 'var(--text-secondary)',
              animation: 'fade-up 0.45s cubic-bezier(0.16,1,0.3,1) 0.05s both',
            }}
          >
            Point your OpenAI client at one base URL and one key. Every request
            is routed to a healthy backend that can serve it, with sub-second
            automatic failover inside the same request and zero markup on
            free-tier models.
          </p>

          <div
            className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 mb-5"
            style={{ animation: 'fade-up 0.45s cubic-bezier(0.16,1,0.3,1) 0.1s both' }}
          >
            <Link href="/login?mode=signup" className="btn btn-primary btn-lg">
              Start free
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
            <Link href="/docs" className="btn btn-ghost btn-lg font-mono text-[13px]">
              <Terminal className="w-4 h-4" style={{ color: 'var(--accent)' }} aria-hidden="true" />
              POST /api/v1/chat/completions
            </Link>
          </div>

          <p
            className="text-[12px] font-mono"
            style={{ color: 'var(--text-muted)' }}
          >
            Ten million tokens at sign-up · a million tokens a day · +50M bonus with Telegram verification
          </p>
        </div>

        {/* Selora-style Split Terminal Showcase */}
        <div
          className="mt-10 sm:mt-12"
          style={{ animation: 'fade-up 0.55s cubic-bezier(0.16,1,0.3,1) 0.16s both' }}
        >
          <CodeTabs
            tabs={REQUEST_TABS}
            endpoint="POST /api/v1/chat/completions"
            response={RESPONSE}
            responseMeta="200 · x-aether-substitute: 0"
          />
        </div>

        {/* 4-Metric Telemetry Strip */}
        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 mt-6">
          {stats.map((s) => (
            <div
              key={s.k}
              className="rounded-xl border px-4 py-3.5 flex flex-col justify-between"
              style={{
                borderColor: 'var(--border-color)',
                background: 'var(--bg-surface)',
              }}
            >
              <dt
                className="text-[10px] font-mono uppercase tracking-wider mb-1 truncate"
                style={{ color: 'var(--text-muted)' }}
              >
                {s.k}
              </dt>
              <dd className="font-display text-lg sm:text-xl font-semibold tabular-nums">
                {s.v}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      {/* --------------------------------------------------- 01 MODEL ZOO */}
      <section
        id="catalogue"
        aria-labelledby="catalogue-heading"
        className="py-16 sm:py-24 border-t"
        style={{ borderColor: 'var(--border-color)' }}
      >
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
          <div>
            <Eyebrow n="01" label="Model Zoo" />
            <h2
              id="catalogue-heading"
              className="font-display text-2xl sm:text-3xl font-semibold tracking-tight mt-3 mb-3"
            >
              Every frontier family, one endpoint.
            </h2>
            <p
              className="text-[14.5px] sm:text-[15.5px] leading-relaxed max-w-[58ch]"
              style={{ color: 'var(--text-secondary)' }}
            >
              The model list is fetched from the providers at runtime and
              collapsed onto canonical IDs we own. Pin{' '}
              <code className="font-mono text-[13px]" style={{ color: 'var(--text-primary)' }}>
                aether-llama-3-3-70b
              </code>{' '}
              in your code and we can move that model across backends without
              breaking your app.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Link href="/models" className="btn btn-primary btn-sm">
              Browse all {catalogueCount ? `${catalogueCount} ` : ''}models
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
            <Link href="/playground" className="btn btn-ghost btn-sm">
              Open Playground
            </Link>
          </div>
        </div>

        {/* Selora Model Cards Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {featuredModels.map((m) => (
            <Link
              key={m.slug}
              href={`/models/${m.slug}`}
              className="aether-card aether-card-interactive p-5 flex flex-col justify-between group"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span
                    className="text-[10.5px] font-mono uppercase tracking-wider px-2 py-0.5 rounded border"
                    style={{
                      borderColor: 'var(--border-color)',
                      background: 'var(--bg-elevated)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {m.vendor}
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-mono" style={{ color: 'var(--success)' }}>
                    <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--success)' }} />
                    Healthy
                  </span>
                </div>

                <h3 className="font-display text-[15.5px] font-semibold leading-snug group-hover:text-[var(--accent)] transition-colors">
                  {m.name}
                </h3>
                <p
                  className="font-mono text-[11.5px] truncate mt-1 mb-4"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {m.slug}
                </p>
              </div>

              <div
                className="pt-3 border-t flex items-center justify-between gap-2 text-[11.5px] font-mono"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <span style={{ color: 'var(--text-secondary)' }}>
                  {formatContext(m.contextWindow)}
                </span>
                {m.isFree ? (
                  <span
                    className="px-2 py-0.5 rounded font-semibold"
                    style={{
                      background: 'var(--success-subtle)',
                      color: 'var(--success)',
                    }}
                  >
                    Free tier
                  </span>
                ) : (
                  <span style={{ color: 'var(--text-primary)' }}>
                    ${m.inputPricePerMillion.toFixed(2)} / ${m.outputPricePerMillion.toFixed(2)} per 1M
                  </span>
                )}
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* --------------------------------------------------- 02 BENTO ARCHITECTURE */}
      <section
        id="request-path"
        aria-labelledby="path-heading"
        className="py-16 sm:py-24 border-t"
        style={{ borderColor: 'var(--border-color)' }}
      >
        <div className="max-w-2xl mb-10">
          <Eyebrow n="02" label="Architecture" />
          <h2
            id="path-heading"
            className="font-display text-2xl sm:text-3xl font-semibold tracking-tight mt-3 mb-3"
          >
            Built like infrastructure, priced like a utility.
          </h2>
          <p
            className="text-[14.5px] sm:text-[15.5px] leading-relaxed"
            style={{ color: 'var(--text-secondary)' }}
          >
            The body you send is the body OpenAI expects. Aether adds canonical
            ID resolution, multi-provider failover, automatic tier routing, and
            token-accurate metering.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Bento Card 01: Pooled Upstreams & Failover Ladder (7 cols) */}
          <div className="lg:col-span-7 aether-card p-5 sm:p-6 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2 mb-4">
                <span className="text-[11px] font-mono uppercase tracking-wider" style={{ color: 'var(--accent)' }}>
                  01 / Pooled Upstreams &amp; Auto-Failover
                </span>
                <Route className="w-4 h-4" style={{ color: 'var(--accent)' }} aria-hidden="true" />
              </div>
              <h3 className="font-display text-lg sm:text-xl font-semibold mb-2">
                Sub-second failover inside a single request
              </h3>
              <p className="text-[13.5px] leading-relaxed mb-5" style={{ color: 'var(--text-secondary)' }}>
                A 429 or a 5xx moves to the next candidate. A 400 or a 401 comes
                back straight away, because a rejected request cannot succeed on
                a retry. When a different model ends up serving the request, the{' '}
                <code className="font-mono text-[12px]" style={{ color: 'var(--text-primary)' }}>
                  x-aether-substitute
                </code>{' '}
                header is set to <code className="font-mono text-[12px]">1</code>.
              </p>
            </div>

            <ol className="space-y-2">
              {FAILOVER.map((step) => (
                <li
                  key={step.n}
                  className="flex items-start gap-3 px-3.5 py-2.5 rounded-xl border"
                  style={{
                    borderColor: 'var(--border-color)',
                    background: 'var(--bg-main)',
                  }}
                >
                  <span
                    className="text-[11px] font-mono tabular-nums shrink-0 pt-0.5"
                    style={{ color: 'var(--accent)' }}
                  >
                    {step.n}
                  </span>
                  <span className="text-[13px] leading-relaxed" style={{ color: 'var(--text-primary)' }}>
                    {step.text}
                  </span>
                </li>
              ))}
            </ol>
          </div>

          {/* Bento Card 02: Canonical Model IDs (5 cols) */}
          <div className="lg:col-span-5 aether-card p-5 sm:p-6 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2 mb-4">
                <span className="text-[11px] font-mono uppercase tracking-wider" style={{ color: 'var(--accent)' }}>
                  02 / Canonical Signatures
                </span>
                <KeyRound className="w-4 h-4" style={{ color: 'var(--accent)' }} aria-hidden="true" />
              </div>
              <h3 className="font-display text-lg sm:text-xl font-semibold mb-2">
                Two upstream listings, one published ID
              </h3>
              <p className="text-[13.5px] leading-relaxed mb-5" style={{ color: 'var(--text-secondary)' }}>
                Vendor prefixes, price tags, and serving suffixes are stripped so
                identical models across multiple providers collapse into one
                resilient slug.
              </p>
            </div>

            <div className="space-y-2.5 font-mono text-[11.5px]">
              {ID_MAP.map((row) => (
                <div
                  key={row.upstream}
                  className="rounded-xl border overflow-hidden"
                  style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}
                >
                  <div
                    className="px-3.5 py-2 border-b flex items-center justify-between gap-2"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <span style={{ color: 'var(--text-muted)' }}>upstream</span>
                    <span className="truncate" style={{ color: 'var(--text-secondary)' }}>
                      {row.upstream}
                    </span>
                  </div>
                  <div className="px-3.5 py-2 flex items-center justify-between gap-2">
                    <span style={{ color: 'var(--text-muted)' }}>published</span>
                    <span style={{ color: 'var(--accent)' }}>aether-llama-3-3-70b</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Bento Card 03: Automatic Routing ("auto") (6 cols) */}
          <div id="auto-routing" className="lg:col-span-6 aether-card p-5 sm:p-6 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2 mb-4">
                <span className="text-[11px] font-mono uppercase tracking-wider" style={{ color: 'var(--accent)' }}>
                  03 / Smart Meta-Model
                </span>
                <Gauge className="w-4 h-4" style={{ color: 'var(--accent)' }} aria-hidden="true" />
              </div>
              <h3 className="font-display text-lg sm:text-xl font-semibold mb-2">
                Send <code className="font-mono text-[15px]">&quot;model&quot;: &quot;auto&quot;</code> and let Aether pick
              </h3>
              <p className="text-[13.5px] leading-relaxed mb-4" style={{ color: 'var(--text-secondary)' }}>
                Three payload signals decide the optimal tier automatically. On the
                free plan, the router only selects zero-cost models.
              </p>

              <ul className="space-y-2.5 mb-5">
                {AUTO_RULES.map((rule) => {
                  const Icon = rule.icon;
                  return (
                    <li key={rule.text} className="flex items-start gap-2.5 text-[13px]">
                      <span
                        className="shrink-0 w-6 h-6 rounded-md flex items-center justify-center mt-0.5"
                        style={{ background: 'var(--accent-subtle)' }}
                      >
                        <Icon className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
                      </span>
                      <span style={{ color: 'var(--text-secondary)' }}>{rule.text}</span>
                    </li>
                  );
                })}
              </ul>
            </div>

            <pre
              className="text-[11.5px] leading-[1.6] overflow-x-auto p-3.5 rounded-xl font-mono border"
              style={{
                borderColor: 'var(--border-color)',
                background: 'var(--bg-code)',
                color: 'var(--text-primary)',
              }}
            >
              <code>{`{ "model": "auto", "reasoning_effort": "low", "messages": [...] }`}</code>
            </pre>
          </div>

          {/* Bento Card 04: Wallet, Flash Deal & Telegram Reserve (6 cols) */}
          <div className="lg:col-span-6 aether-card p-5 sm:p-6 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2 mb-4">
                <span className="text-[11px] font-mono uppercase tracking-wider" style={{ color: 'var(--accent)' }}>
                  04 / Token Ledger &amp; Bonuses
                </span>
                <Wallet className="w-4 h-4" style={{ color: 'var(--accent)' }} aria-hidden="true" />
              </div>
              <h3 className="font-display text-lg sm:text-xl font-semibold mb-2">
                Daily allowances, reserve bonuses, and pay-as-you-go wallet
              </h3>
              <p className="text-[13.5px] leading-relaxed mb-5" style={{ color: 'var(--text-secondary)' }}>
                Every account receives a sign-up grant or monthly allowance plus a daily
                ceiling. Fund your USD wallet anytime to unlock all metered models and higher throughput.
              </p>
            </div>

            <div className="grid sm:grid-cols-3 gap-2.5">
              <div
                className="p-3.5 rounded-xl border"
                style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}
              >
                <p className="text-[10px] font-mono uppercase tracking-wider mb-1" style={{ color: 'var(--accent)' }}>
                  Telegram Bot
                </p>
                <p className="font-display text-base font-semibold">+50M tokens</p>
                <p className="text-[11.5px] mt-1" style={{ color: 'var(--text-muted)' }}>
                  One-time free-tier reserve bonus
                </p>
              </div>

              <div
                className="p-3.5 rounded-xl border"
                style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}
              >
                <p className="text-[10px] font-mono uppercase tracking-wider mb-1" style={{ color: 'var(--accent)' }}>
                  $3 Flash Deal
                </p>
                <p className="font-display text-base font-semibold">+30M Pro</p>
                <p className="text-[11.5px] mt-1" style={{ color: 'var(--text-muted)' }}>
                  Unlocks all paid &amp; metered models
                </p>
              </div>

              <div
                className="p-3.5 rounded-xl border"
                style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}
              >
                <p className="text-[10px] font-mono uppercase tracking-wider mb-1" style={{ color: 'var(--accent)' }}>
                  Referrals
                </p>
                <p className="font-display text-base font-semibold">+5M each</p>
                <p className="text-[11.5px] mt-1" style={{ color: 'var(--text-muted)' }}>
                  For you and every invited builder
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* --------------------------------------------------- 03 PIPELINE */}
      <section
        id="pipeline"
        aria-labelledby="pipeline-heading"
        className="py-16 sm:py-24 border-t"
        style={{ borderColor: 'var(--border-color)' }}
      >
        <div className="max-w-2xl mb-10">
          <Eyebrow n="03" label="Three-step setup" />
          <h2
            id="pipeline-heading"
            className="font-display text-2xl sm:text-3xl font-semibold tracking-tight mt-3 mb-3"
          >
            From zero to first token in under a minute.
          </h2>
          <p
            className="text-[14.5px] sm:text-[15.5px] leading-relaxed"
            style={{ color: 'var(--text-secondary)' }}
          >
            No custom client libraries or proprietary wrappers. Use the official
            OpenAI SDK in TypeScript, Python, Go, or Rust.
          </p>
        </div>

        <ol className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {FLOW.map((item) => (
            <li
              key={item.step}
              className="aether-card p-5 sm:p-6 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-4">
                  <span
                    className="text-[11px] font-mono px-2 py-0.5 rounded border"
                    style={{
                      borderColor: 'color-mix(in srgb, var(--accent) 30%, transparent)',
                      background: 'var(--accent-subtle)',
                      color: 'var(--accent)',
                    }}
                  >
                    STEP {item.step}
                  </span>
                </div>
                <h3 className="font-display text-[16px] font-semibold mb-2">
                  {item.title}
                </h3>
                <p
                  className="text-[13.5px] leading-relaxed mb-5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {item.body}
                </p>
              </div>

              <div
                className="px-3 py-2 rounded-lg border font-mono text-[11.5px] truncate"
                style={{
                  borderColor: 'var(--border-color)',
                  background: 'var(--bg-main)',
                  color: 'var(--text-primary)',
                }}
              >
                {item.code}
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* --------------------------------------------------- 04 PRICING */}
      <section
        id="plans"
        aria-labelledby="plans-heading"
        className="py-16 sm:py-24 border-t"
        style={{ borderColor: 'var(--border-color)' }}
      >
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
          <div className="max-w-2xl">
            <Eyebrow n="04" label="Pricing & Plans" />
            <h2
              id="plans-heading"
              className="font-display text-2xl sm:text-3xl font-semibold tracking-tight mt-3 mb-3"
            >
              A free plan with a real allowance.
            </h2>
            <p
              className="text-[14.5px] sm:text-[15.5px] leading-relaxed"
              style={{ color: 'var(--text-secondary)' }}
            >
              Ten million tokens when you sign up, and a million tokens a day
              after that. No card, and no trial clock. The free plan reaches the
              models that cost nothing; every paid plan or wallet top-up opens
              the metered frontier models as well.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Link href="/pricing" className="btn btn-ghost btn-sm">
              Compare plans
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
            <Link href="/dashboard/wallet" className="btn btn-primary btn-sm">
              Wallet &amp; +50M Bonus
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
          {PLAN_CATALOG.map((plan) => {
            const isPopular = plan.id === 'pro';
            return (
              <div
                key={plan.id}
                className="aether-card p-5 flex flex-col justify-between relative"
                style={{
                  borderColor: isPopular ? 'color-mix(in srgb, var(--accent) 45%, var(--border-color))' : 'var(--border-color)',
                }}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <h3 className="font-display text-[15px] font-semibold">{plan.name}</h3>
                    {isPopular && (
                      <span
                        className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded font-semibold"
                        style={{
                          background: 'var(--accent-subtle)',
                          color: 'var(--accent)',
                        }}
                      >
                        Popular
                      </span>
                    )}
                  </div>

                  <div className="flex items-baseline gap-1 mb-3">
                    <span className="font-display text-2xl font-semibold tabular-nums">
                      {plan.price === 0 ? '$0' : `$${plan.price}`}
                    </span>
                    <span className="text-[12px] font-mono" style={{ color: 'var(--text-muted)' }}>
                      /{plan.period === 'forever' ? 'forever' : 'mo'}
                    </span>
                  </div>

                  <p className="text-[12px] font-mono mb-4" style={{ color: 'var(--text-secondary)' }}>
                    {plan.id === 'free'
                      ? '10,000,000 sign-up + 1M / day'
                      : plan.monthlyTokens === null
                      ? 'Unlimited monthly tokens'
                      : `${plan.monthlyTokens.toLocaleString('en-US')} tokens / mo`}
                  </p>
                </div>

                <div
                  className="pt-3 border-t text-[11.5px] font-mono flex items-center justify-between"
                  style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
                >
                  <span>{plan.rateLimitPerMinute} RPM</span>
                  <span style={{ color: plan.id === 'free' ? 'var(--success)' : 'var(--accent)' }}>
                    {plan.id === 'free' ? 'Free models' : 'All models'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* --------------------------------------------------- FINAL SELORA CTA */}
      <section className="pb-16 sm:pb-24">
        <div
          className="relative overflow-hidden rounded-2xl border p-8 sm:p-12 text-center"
          style={{
            borderColor: 'var(--border-strong)',
            background:
              'radial-gradient(80% 100% at 50% 0%, var(--accent-subtle), var(--bg-surface) 70%)',
          }}
        >
          <div className="max-w-xl mx-auto">
            <div className="inline-flex justify-center mb-4">
              <Logo size="sm" />
            </div>
            <h2 className="font-display text-2xl sm:text-4xl font-semibold tracking-tight mb-4">
              Point it at your app today.
            </h2>
            <p
              className="text-[14.5px] sm:text-[15.5px] leading-relaxed mb-8"
              style={{ color: 'var(--text-secondary)' }}
            >
              Create a key, change the base URL, and the rest of your code stays
              where it is. Keys look like{' '}
              <code className="font-mono text-[13px]" style={{ color: 'var(--text-primary)' }}>
                aether_live_...
              </code>{' '}
              and can be scoped or revoked from your console at any time.
            </p>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3">
              <Link href="/login?mode=signup" className="btn btn-primary btn-lg">
                Create free account
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
              <Link href="/models" className="btn btn-ghost btn-lg">
                Explore model catalogue
              </Link>
            </div>
          </div>
        </div>
      </section>
    </GatewayShell>
  );
}

function Eyebrow({ n, label }: { n: string; label: string }) {
  return (
    <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.12em]">
      <span style={{ color: 'var(--accent)' }}>{n}</span>
      <span style={{ color: 'var(--text-muted)' }}>/</span>
      <span style={{ color: 'var(--text-secondary)' }}>{label}</span>
    </div>
  );
}
