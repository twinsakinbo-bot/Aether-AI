import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ArrowRight, Cpu, Eye, Brain, Wrench, MessageSquare } from 'lucide-react';
import { GatewayShell } from '@/components/site/GatewayShell';
import { CodeBlock } from '@/components/gateway/CodeBlock';
import { VendorMark } from '@/components/gateway/VendorMark';
import { getModelBySlug } from '@/lib/gateway/catalog';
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
  let model: Awaited<ReturnType<typeof getModelBySlug>> = null;
  try {
    model = await getModelBySlug(slug);
  } catch {
    model = null;
  }

  if (!model || !model.isEnabled) {
    notFound();
  }

  const siteUrl = SITE_URL;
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
          className="inline-flex items-center gap-1.5 text-sm transition-colors hover:opacity-70 mb-8"
          style={{ color: 'var(--text-secondary)' }}
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          All models
        </Link>

        <div className="grid lg:grid-cols-[1fr_320px] gap-10 lg:gap-14">
          {/* ------------------------------------------------------ main */}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-4">
              <span
                className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono"
                style={{ background: 'var(--accent-subtle)', color: 'var(--accent)' }}
              >
                {TIER_LABEL[model.tier] || model.tier}
              </span>
              {model.isFree && (
                <span
                  className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono border"
                  style={{
                    color: 'var(--success)',
                    background: 'var(--success-subtle)',
                    borderColor: 'color-mix(in srgb, var(--success) 30%, transparent)',
                  }}
                >
                  free
                </span>
              )}
            </div>

            <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight mb-3">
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
                <h2 className="text-xs font-medium uppercase tracking-wider mb-4" style={{ color: 'var(--text-muted)' }}>
                  Capabilities
                </h2>
                <div className="flex flex-wrap gap-2">
                  {capabilities.map((cap) => {
                    const Icon = CAPABILITY_ICONS[cap] || Cpu;
                    return (
                      <span
                        key={cap}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs"
                        style={{ borderColor: 'var(--border-color)', color: 'var(--text-secondary)' }}
                      >
                        <Icon className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
                        {cap}
                      </span>
                    );
                  })}
                </div>
              </section>
            )}

            {/* ------------------------------------------------ examples */}
            <section>
              <h2 className="text-xs font-medium uppercase tracking-wider mb-4" style={{ color: 'var(--text-muted)' }}>
                Call it
              </h2>
              <div className="space-y-4">
                <CodeBlock code={curl} language="bash" label="curl" />
                <CodeBlock code={node} language="javascript" label="Node" />
                <CodeBlock code={python} language="python" label="Python" />
              </div>
              <p className="text-xs mt-4" style={{ color: 'var(--text-muted)' }}>
                The endpoint takes OpenAI's chat completions format, so the official SDKs
                work by changing the base URL and the key.
              </p>
            </section>
          </div>

          {/* ----------------------------------------------------- aside */}
          <aside className="lg:sticky lg:top-24 lg:self-start">
            <div
              className="rounded-2xl border p-5"
              style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
            >
              <h2 className="text-xs font-medium uppercase tracking-wider mb-4" style={{ color: 'var(--text-muted)' }}>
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

            <div
              className="mt-4 rounded-2xl border p-5"
              style={{
                borderColor: 'color-mix(in srgb, var(--accent) 22%, var(--border-color))',
                background: 'var(--accent-subtle)',
              }}
            >
              <h3 className="font-display text-[15px] font-semibold mb-2">Try it live</h3>
              <p className="text-[13px] leading-relaxed mb-4" style={{ color: 'var(--text-secondary)' }}>
                Send a prompt to this model in the playground and read the raw response.
              </p>
              <Link
                href={`/playground?model=${model.slug}`}
                className="inline-flex items-center gap-1.5 text-sm font-medium transition-opacity hover:opacity-80"
                style={{ color: 'var(--accent)' }}
              >
                Open the playground
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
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
