import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ArrowRight, Cpu, Eye, Brain, Wrench, MessageSquare, Zap } from 'lucide-react';
import { GatewayShell } from '@/components/site/GatewayShell';
import { CodeBlock } from '@/components/gateway/CodeBlock';
import { VendorMark } from '@/components/gateway/VendorMark';
import { getModelBySlug, listCatalog } from '@/lib/gateway/catalog';
import { isAutoModelSlug } from '@/lib/gateway/router';
import { SITE_URL } from '@/lib/config/site';

export const dynamic = 'force-dynamic';

/**
 * One model in the catalogue.
 *
 * The page shows what the model is and how to call it. The id in every code
 * sample is the published id, not the upstream one, so copying a sample and
 * running it works.
 */

const CAPABILITY_ICONS: Record<string, typeof Cpu> = {
  chat: MessageSquare,
  vision: Eye,
  tools: Wrench,
  reasoning: Brain,
};

const TIER_LABEL: Record<string, string> = {
  fast: 'Fast',
  balanced: 'Balanced',
  quality: 'Quality',
  vision: 'Vision',
  reasoning: 'Reasoning',
};

function price(value: number): string {
  if (value <= 0) return 'Free';
  if (value < 0.01) return `$${value.toFixed(4)}`;
  return `$${value.toFixed(2)}`;
}

function formatTokens(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(value % 1_000_000 === 0 ? 0 : 1)}M`;
  if (value >= 1_000) return `${Math.round(value / 1_000)}K`;
  return String(value);
}

export default async function ModelDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const siteUrl = SITE_URL;

  if (isAutoModelSlug(slug)) {
    let catalog: Awaited<ReturnType<typeof listCatalog>> = [];
    try {
      catalog = await listCatalog();
    } catch {
      catalog = [];
    }

    const eligibleChat = catalog.filter(
      (item) =>
        item.isAutoSelectable &&
        (item.kind === 'chat' || (item.capabilities || '').includes('chat'))
    );
    const freeEligible = eligibleChat.filter((item) => item.isFree);
    const maxContext = eligibleChat.reduce((max, item) => Math.max(max, item.contextWindow), 0);
    const maxOutput = eligibleChat.reduce((max, item) => Math.max(max, item.maxOutputTokens), 0);
    const sampleModels = (freeEligible.length > 0 ? freeEligible : eligibleChat).slice(0, 6);

    const autoCurl = `curl ${siteUrl}/api/v1/chat/completions \\
  -H "Authorization: Bearer aether_live_your_key_here" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "auto",
    "messages": [
      { "role": "user", "content": "Hello" }
    ]
  }'`;

    const autoNode = `import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "${siteUrl}/api/v1",
  apiKey: process.env.AETHER_API_KEY,
});

const completion = await client.chat.completions.create({
  model: "auto",
  messages: [{ role: "user", content: "Hello" }],
});

console.log(completion.model, completion.choices[0].message.content);`;

    const autoPython = `from openai import OpenAI

client = OpenAI(
    base_url="${siteUrl}/api/v1",
    api_key=os.environ["AETHER_API_KEY"],
)

completion = client.chat.completions.create(
    model="auto",
    messages=[{"role": "user", "content": "Hello"}],
)

print(completion.model, completion.choices[0].message.content)`;

    return (
      <GatewayShell>
        <div className="py-10 sm:py-14">
          <Link
            href="/models"
            className="inline-flex items-center gap-1.5 text-sm nav-link mb-8"
            style={{ color: 'var(--text-secondary)' }}
          >
            <ArrowLeft className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
            All models
          </Link>

          <div className="grid lg:grid-cols-[1fr_320px] gap-10 lg:gap-12">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-3 mb-4 text-xs font-mono">
                <span className="inline-flex items-center gap-1.5" style={{ color: 'var(--accent)' }}>
                  <Zap className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                  Smart router
                </span>
                <span style={{ color: 'var(--success)' }}>
                  Plan-aware failover
                </span>
              </div>

              <h1 className="font-display text-3xl sm:text-4xl font-medium tracking-[-0.02em] mb-3">
                Aether Auto Router
              </h1>

              <p className="text-sm font-mono mb-6" style={{ color: 'var(--text-muted)' }}>
                auto · alias: aether-auto
              </p>

              <p className="text-[15px] leading-relaxed mb-8 max-w-2xl" style={{ color: 'var(--text-secondary)' }}>
                Pass <code className="font-mono text-xs">auto</code> (or omit the model field) to let
                the gateway pick the strongest healthy model for each request. Vision inputs route to
                multimodal models, tool schemas prioritize function-calling models, reasoning budgets
                route to reasoning models, and cooling-down routes are avoided automatically.
              </p>

              <section className="mb-10">
                <h2 className="text-xs font-medium mb-4" style={{ color: 'var(--text-muted)' }}>
                  Routing capabilities
                </h2>
                <div className="flex flex-wrap gap-2">
                  {(['chat', 'vision', 'tools', 'reasoning'] as const).map((cap) => {
                    const Icon = CAPABILITY_ICONS[cap] || Cpu;
                    return (
                      <span
                        key={cap}
                        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs"
                        style={{ borderColor: 'var(--border-color)', color: 'var(--text-secondary)' }}
                      >
                        <Icon className="w-4 h-4" strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
                        {cap}
                      </span>
                    );
                  })}
                </div>
              </section>

              {sampleModels.length > 0 && (
                <section className="mb-10">
                  <h2 className="text-xs font-medium mb-4" style={{ color: 'var(--text-muted)' }}>
                    Live models in auto pool
                  </h2>
                  <div className="grid sm:grid-cols-2 gap-3">
                    {sampleModels.map((item) => (
                      <Link
                        key={item.slug}
                        href={`/models/${item.slug}`}
                        className="aether-card p-4 transition-colors hover:border-[var(--accent)]"
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="text-sm font-medium truncate">{item.displayName}</span>
                          <span
                            className="text-[11px] font-mono shrink-0"
                            style={{ color: item.isFree ? 'var(--success)' : 'var(--text-muted)' }}
                          >
                            {item.isFree ? 'Free' : TIER_LABEL[item.tier] || item.tier}
                          </span>
                        </div>
                        <p className="text-xs font-mono truncate" style={{ color: 'var(--text-muted)' }}>
                          {item.slug}
                        </p>
                      </Link>
                    ))}
                  </div>
                </section>
              )}

              <section>
                <h2 className="text-xs font-medium mb-4" style={{ color: 'var(--text-muted)' }}>
                  Call it
                </h2>
                <div className="space-y-4">
                  <CodeBlock code={autoCurl} language="bash" label="cURL" />
                  <CodeBlock code={autoNode} language="javascript" label="TypeScript" />
                  <CodeBlock code={autoPython} language="python" label="Python" />
                </div>
                <p className="text-xs mt-4" style={{ color: 'var(--text-muted)' }}>
                  Every response returns the exact canonical slug that answered in both the JSON{' '}
                  <code className="font-mono">model</code> field and the{' '}
                  <code className="font-mono">x-aether-model</code> header. Also works across{' '}
                  <code className="font-mono">/api/v1/messages</code> and media endpoints.
                </p>
              </section>
            </div>

            <aside className="lg:sticky lg:top-24 lg:self-start space-y-4">
              <div className="aether-card p-5">
                <h2 className="text-xs font-medium mb-4" style={{ color: 'var(--text-muted)' }}>
                  Specification
                </h2>
                <dl className="space-y-3 text-sm">
                  <SpecRow label="Slug" value="auto" mono />
                  <SpecRow label="Alias" value="aether-auto" mono />
                  <SpecRow
                    label="Live eligible pool"
                    value={eligibleChat.length > 0 ? `${eligibleChat.length} models` : 'Dynamic'}
                  />
                  <SpecRow
                    label="Free-tier pool"
                    value={freeEligible.length > 0 ? `${freeEligible.length} models` : 'Plan-scoped'}
                  />
                  <SpecRow
                    label="Max context"
                    value={maxContext > 0 ? formatTokens(maxContext) : 'Up to 1M'}
                  />
                  <SpecRow
                    label="Max output"
                    value={maxOutput > 0 ? formatTokens(maxOutput) : 'Model dependent'}
                  />
                  <SpecRow label="Failover" value="Automatic, plan-safe" />
                </dl>
              </div>

              <div className="aether-card p-5">
                <h3 className="font-display text-[15px] font-medium mb-2">Try in workspace</h3>
                <p className="text-[13px] leading-relaxed mb-4" style={{ color: 'var(--text-secondary)' }}>
                  Send a prompt with auto routing enabled and see which live model answers each turn.
                </p>
                <Link href="/playground?model=auto" className="btn btn-primary btn-sm w-full">
                  Open playground
                  <ArrowRight className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                </Link>
              </div>
            </aside>
          </div>
        </div>
      </GatewayShell>
    );
  }

  let model: Awaited<ReturnType<typeof getModelBySlug>> = null;
  let catalogUnavailable = false;
  try {
    model = await getModelBySlug(slug);
  } catch {
    catalogUnavailable = true;
  }

  if (catalogUnavailable) {
    return (
      <GatewayShell>
        <div className="py-16 sm:py-24 max-w-lg mx-auto text-center space-y-4">
          <h1 className="font-display text-2xl font-medium tracking-[-0.02em]">
            Catalog temporarily unavailable
          </h1>
          <p className="text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            We could not load details for <code className="font-mono text-xs">{slug}</code> right now.
            Please refresh in a moment or browse all models.
          </p>
          <div className="pt-2 flex items-center justify-center gap-3">
            <Link href="/models" className="btn btn-primary btn-sm">
              Browse models
            </Link>
            <Link href="/status" className="btn btn-sm">
              System status
            </Link>
          </div>
        </div>
      </GatewayShell>
    );
  }

  if (!model || !model.isEnabled) {
    notFound();
  }

  const capabilities = (model.capabilities || '').split(',').filter(Boolean);

  const curl = `curl ${siteUrl}/api/v1/chat/completions \\
  -H "Authorization: Bearer aether_live_your_key_here" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "${model.slug}",
    "messages": [
      { "role": "user", "content": "Hello" }
    ]
  }'`;

  const node = `import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "${siteUrl}/api/v1",
  apiKey: process.env.AETHER_API_KEY,
});

const completion = await client.chat.completions.create({
  model: "${model.slug}",
  messages: [{ role: "user", content: "Hello" }],
});

console.log(completion.choices[0].message.content);`;

  const python = `from openai import OpenAI

client = OpenAI(
    base_url="${siteUrl}/api/v1",
    api_key=os.environ["AETHER_API_KEY"],
)

completion = client.chat.completions.create(
    model="${model.slug}",
    messages=[{"role": "user", "content": "Hello"}],
)

print(completion.choices[0].message.content)`;

  return (
    <GatewayShell>
      <div className="py-10 sm:py-14">
        <Link
          href="/models"
          className="inline-flex items-center gap-1.5 text-sm nav-link mb-8"
          style={{ color: 'var(--text-secondary)' }}
        >
          <ArrowLeft className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
          All models
        </Link>

        <div className="grid lg:grid-cols-[1fr_320px] gap-10 lg:gap-12">
          {/* ------------------------------------------------------ main */}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3 mb-4 text-xs font-mono">
              <span style={{ color: 'var(--accent)' }}>
                {TIER_LABEL[model.tier] || model.tier} tier
              </span>
              {model.isFree && (
                <span style={{ color: 'var(--success)' }}>
                  Free tier
                </span>
              )}
            </div>

            <h1 className="font-display text-3xl sm:text-4xl font-medium tracking-[-0.02em] mb-3">
              {model.displayName}
            </h1>

            <p className="text-sm font-mono mb-6" style={{ color: 'var(--text-muted)' }}>
              {model.slug}
            </p>

            {model.description && (
              <p className="text-[15px] leading-relaxed mb-8 max-w-2xl" style={{ color: 'var(--text-secondary)' }}>
                {model.description}
              </p>
            )}

            {/* ------------------------------------------- capabilities */}
            {capabilities.length > 0 && (
              <section className="mb-10">
                <h2 className="text-xs font-medium mb-4" style={{ color: 'var(--text-muted)' }}>
                  Capabilities
                </h2>
                <div className="flex flex-wrap gap-2">
                  {capabilities.map((cap) => {
                    const Icon = CAPABILITY_ICONS[cap] || Cpu;
                    return (
                      <span
                        key={cap}
                        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs"
                        style={{ borderColor: 'var(--border-color)', color: 'var(--text-secondary)' }}
                      >
                        <Icon className="w-4 h-4" strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
                        {cap}
                      </span>
                    );
                  })}
                </div>
              </section>
            )}

            {/* ------------------------------------------------ examples */}
            <section>
              <h2 className="text-xs font-medium mb-4" style={{ color: 'var(--text-muted)' }}>
                Call it
              </h2>
              <div className="space-y-4">
                <CodeBlock code={curl} language="bash" label="cURL" />
                <CodeBlock code={node} language="javascript" label="TypeScript" />
                <CodeBlock code={python} language="python" label="Python" />
              </div>
              <p className="text-xs mt-4" style={{ color: 'var(--text-muted)' }}>
                The endpoint accepts OpenAI chat completions payloads, so official SDKs
                work by changing baseURL and apiKey.
              </p>
            </section>
          </div>

          {/* ----------------------------------------------------- aside */}
          <aside className="lg:sticky lg:top-24 lg:self-start space-y-4">
            <div className="aether-card p-5">
              <h2 className="text-xs font-medium mb-4" style={{ color: 'var(--text-muted)' }}>
                Specification
              </h2>
              <dl className="space-y-3 text-sm">
                <SpecRow
                  label="Made by"
                  value={model.vendor || 'Unknown'}
                  mark={model.vendor || undefined}
                />
                <SpecRow label="Family" value={model.group || 'Other'} />
                <SpecRow label="Context window" value={formatTokens(model.contextWindow)} />
                <SpecRow label="Max output" value={formatTokens(model.maxOutputTokens)} />
                <SpecRow label="Input / M tokens" value={price(model.inputPricePerMillion)} />
                <SpecRow label="Output / M tokens" value={price(model.outputPricePerMillion)} />
                <SpecRow
                  label="Auto routing"
                  value={model.isAutoSelectable ? 'Eligible' : 'Excluded'}
                />
              </dl>
            </div>

            <div className="aether-card p-5">
              <h3 className="font-display text-[15px] font-medium mb-2">Try in workspace</h3>
              <p className="text-[13px] leading-relaxed mb-4" style={{ color: 'var(--text-secondary)' }}>
                Send a prompt to this model in the playground and inspect the raw response.
              </p>
              <Link href={`/playground?model=${model.slug}`} className="btn btn-primary btn-sm w-full">
                Open playground
                <ArrowRight className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
              </Link>
            </div>
          </aside>
        </div>
      </div>
    </GatewayShell>
  );
}

function SpecRow({
  label,
  value,
  mono,
  mark,
}: {
  label: string;
  value: string;
  mono?: boolean;
  /** The maker's logo, when the row names a maker. */
  mark?: string;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-xs shrink-0" style={{ color: 'var(--text-muted)' }}>
        {label}
      </dt>
      <dd
        className={`flex items-center justify-end gap-2 text-right truncate ${mono ? 'text-[11px] font-mono' : 'tabular-nums'}`}
        title={value}
        style={{ color: 'var(--text-primary)' }}
      >
        {mark ? <VendorMark vendor={mark} size={16} /> : null}
        <span className="truncate">{value}</span>
      </dd>
    </div>
  );
}
