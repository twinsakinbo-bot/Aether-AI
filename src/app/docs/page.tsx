import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  KeyRound,
  Terminal,
  Layers,
  AlertCircle,
  Gauge,
  Code2,
  Cpu,
  CheckCircle2,
  Play,
} from 'lucide-react';
import { GatewayShell } from '@/components/site/GatewayShell';
import { CodeBlock } from '@/components/gateway/CodeBlock';
import { DocsTryIt, type LiveCatalogModel } from '@/components/gateway/DocsTryIt';
import { SITE_URL } from '@/lib/config/site';
import { listCatalog } from '@/lib/gateway/catalog';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Developer Documentation · Aether AI Gateway',
  description:
    'Complete developer documentation and API reference for the Aether AI gateway: OpenAI & Anthropic wire compatibility, streaming, multimodal endpoints, failover routing, and rate limits.',
};

const NAV_GROUPS = [
  {
    category: 'Getting started',
    items: [
      { id: 'quickstart', label: 'Quickstart & SDKs', icon: Terminal },
      { id: 'authentication', label: 'Authentication', icon: KeyRound },
      { id: 'base-url', label: 'Base URL & wire formats', icon: Terminal },
      { id: 'try-it', label: 'Live API explorer', icon: Play },
    ],
  },
  {
    category: 'Text & reasoning',
    items: [
      { id: 'chat', label: 'Chat completions', icon: Layers, badge: 'POST' },
      { id: 'messages', label: 'Anthropic messages', icon: Layers, badge: 'POST' },
      { id: 'models', label: 'List models', icon: BookOpen, badge: 'GET' },
      { id: 'streaming', label: 'Server-sent streaming', icon: Code2 },
    ],
  },
  {
    category: 'Multimodal API',
    items: [
      { id: 'images', label: 'Image generation', icon: BookOpen, badge: 'POST' },
      { id: 'audio', label: 'Speech & transcription', icon: Terminal, badge: 'POST' },
      { id: 'video', label: 'Video generation', icon: Cpu, badge: 'POST' },
    ],
  },
  {
    category: 'Routing & reliability',
    items: [
      { id: 'auto', label: 'Auto routing & failover', icon: Gauge },
      { id: 'errors', label: 'Status codes & errors', icon: AlertCircle },
      { id: 'limits', label: 'Quotas & rate limits', icon: CheckCircle2 },
    ],
  },
];

export default async function DocsPage() {
  const siteUrl = SITE_URL;

  let liveModels: LiveCatalogModel[] = [];
  let catalogOnline = false;
  try {
    const catalog = await listCatalog();
    catalogOnline = true;
    const chatOnly = catalog.filter((m) => !m.kind || m.kind === 'chat');
    const pool = chatOnly.length > 0 ? chatOnly : catalog;
    liveModels = [...pool]
      .sort((a, b) => Number(b.isFree) - Number(a.isFree) || a.sortOrder - b.sortOrder)
      .map((m) => ({
        slug: m.slug,
        name: m.displayName,
        vendor: m.vendor || '',
        kind: m.kind || 'chat',
        isFree: m.isFree,
        contextWindow: m.contextWindow,
      }));
  } catch {
    // Graceful degradation when catalog database is temporarily unreachable.
  }

  const primaryLiveModel = liveModels[0];
  const exampleModelSlug = primaryLiveModel?.slug || 'auto';

  const authCurl = `curl ${siteUrl}/api/v1/models \\
  -H "Authorization: Bearer aether_live_your_key_here"`;

  const authNode = `import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "${siteUrl}/api/v1",
  apiKey: process.env.AETHER_API_KEY,
});

const response = await client.chat.completions.create({
  model: "${exampleModelSlug}",
  messages: [{ role: "user", content: "Explain distributed consensus in 3 bullet points." }],
});`;

  const authPython = `from openai import OpenAI
import os

client = OpenAI(
    base_url="${siteUrl}/api/v1",
    api_key=os.environ["AETHER_API_KEY"],
)

chat = client.chat.completions.create(
    model="${exampleModelSlug}",
    messages=[{"role": "user", "content": "Hello from Python"}],
)`;

  const claudeCodeEnv = `export ANTHROPIC_BASE_URL="${siteUrl}/api/v1"
export ANTHROPIC_API_KEY="aether_live_your_key_here"`;

  const chatCurl = `curl ${siteUrl}/api/v1/chat/completions \\
  -H "Authorization: Bearer aether_live_your_key_here" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "${exampleModelSlug}",
    "messages": [
      { "role": "system", "content": "You are terse." },
      { "role": "user", "content": "What is a rate limiter?" }
    ],
    "temperature": 0.4,
    "max_tokens": 512
  }'`;

  const chatResponse = `{
  "id": "aether-2f3c...",
  "object": "chat.completion",
  "created": 1767225600,
  "model": "${exampleModelSlug}",
  "choices": [
    {
      "index": 0,
      "message": {
        "role": "assistant",
        "content": "A rate limiter caps how many requests..."
      },
      "finish_reason": "stop"
    }
  ],
  "usage": {
    "prompt_tokens": 24,
    "completion_tokens": 96,
    "total_tokens": 120
  }
}`;

  const streamCurl = `curl -N ${siteUrl}/api/v1/chat/completions \\
  -H "Authorization: Bearer aether_live_your_key_here" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "auto",
    "messages": [{ "role": "user", "content": "Write a haiku about caching" }],
    "stream": true
  }'`;

  const streamOutput = `data: {"id":"aether-2f3c","object":"chat.completion.chunk","choices":[{"index":0,"delta":{"content":"Layers"}}]}

data: {"id":"aether-2f3c","object":"chat.completion.chunk","choices":[{"index":0,"delta":{"content":" of"}}]}

data: {"id":"aether-2f3c","object":"chat.completion.chunk","choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}

data: [DONE]`;

  const messagesCurl = `curl ${siteUrl}/api/v1/messages \\
  -H "x-api-key: aether_live_your_key_here" \\
  -H "anthropic-version: 2023-06-01" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "${exampleModelSlug}",
    "max_tokens": 512,
    "system": "You are terse.",
    "messages": [
      { "role": "user", "content": "What is a rate limiter?" }
    ]
  }'`;

  const messagesResponse = `{
  "id": "msg_9f2c1a4b7d3e",
  "type": "message",
  "role": "assistant",
  "model": "${exampleModelSlug}",
  "content": [
    { "type": "text", "text": "A rate limiter caps how many requests..." }
  ],
  "stop_reason": "end_turn",
  "stop_sequence": null,
  "usage": { "input_tokens": 24, "output_tokens": 96 }
}`;

  const imageCurl = `curl ${siteUrl}/api/v1/images/generations \\
  -H "Authorization: Bearer aether_live_your_key_here" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "aether-your-image-model",
    "prompt": "A brass telescope on a windowsill at dawn",
    "n": 1,
    "size": "1024x1024"
  }'`;

  const imageResponse = `{
  "created": 1767225600,
  "data": [ { "b64_json": "iVBORw0KGgoAAAANSUhEUg..." } ]
}`;

  const speechCurl = `curl ${siteUrl}/api/v1/audio/speech \\
  -H "Authorization: Bearer aether_live_your_key_here" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "aether-your-speech-model",
    "input": "The gateway is live.",
    "voice": "alloy",
    "response_format": "mp3"
  }' --output speech.mp3`;

  const transcribeCurl = `curl ${siteUrl}/api/v1/audio/transcriptions \\
  -H "Authorization: Bearer aether_live_your_key_here" \\
  -F model=aether-your-transcription-model \\
  -F file=@speech.mp3`;

  const videoCurl = `curl ${siteUrl}/api/v1/videos/generations \\
  -H "Authorization: Bearer aether_live_your_key_here" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "aether-your-video-model",
    "prompt": "Waves breaking over a black sand beach"
  }'`;

  const videoResponse = `{
  "id": "job_5d81f0",
  "object": "video.generation",
  "created": 1767225600,
  "model": "aether-your-video-model",
  "status": "queued"
}`;

  const errorsTable = [
    { code: '400', name: 'invalid_request_error', what: 'The request body is malformed, missing required fields, or incompatible with the chosen model modality.' },
    { code: '401', name: 'authentication_error', what: 'The API key is missing, revoked, or invalid.' },
    { code: '402', name: 'insufficient_quota', what: 'Your monthly plan allowance and wallet bonus balance have been exhausted.' },
    { code: '404', name: 'model_not_found', what: 'The requested model slug is not in the published gateway catalog.' },
    { code: '429', name: 'rate_limit_error', what: 'Too many requests sent within the rolling 60-second rate window.' },
    { code: '502', name: 'upstream_error', what: 'Every upstream provider in the failover ladder returned an error for this model.' },
  ];

  return (
    <GatewayShell width="wide">
      <div className="pt-12 sm:pt-16 pb-24 sm:pb-32">
        {/* Top Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10 pb-8 border-b" style={{ borderColor: 'var(--border-color)' }}>
          <div>
            <p className="text-xs font-mono mb-3" style={{ color: 'var(--accent)' }}>
              Developer reference · v1 wire contract
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-medium tracking-[-0.02em] leading-[1.08]">
              Aether gateway docs
            </h1>
            <p
              className="text-[15px] leading-relaxed mt-3 max-w-[66ch]"
              style={{ color: 'var(--text-secondary)' }}
            >
              One unified gateway speaking both wire formats the AI ecosystem runs on. Point any OpenAI SDK at{' '}
              <code className="font-mono text-[13px] px-1.5 py-0.5 rounded" style={{ background: 'var(--surface-raised)', color: 'var(--text-primary)' }}>
                /api/v1/chat/completions
              </code>{' '}
              or any Anthropic client at{' '}
              <code className="font-mono text-[13px] px-1.5 py-0.5 rounded" style={{ background: 'var(--surface-raised)', color: 'var(--text-primary)' }}>
                /api/v1/messages
              </code>{' '}
              with multi-provider failover, unified token metering, and multimodal endpoints.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Link href="/playground" className="btn btn-sm">
              Open playground
            </Link>
            <Link href="/dashboard/api-keys" className="btn btn-primary btn-sm">
              Get API key
              <ArrowRight className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
            </Link>
          </div>
        </div>

        {/* Mobile Horizontal Jump Bar */}
        <div className="flex lg:hidden items-center gap-2 overflow-x-auto no-scrollbar mb-8">
          {NAV_GROUPS.flatMap((g) => g.items).map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              className="h-8 inline-flex items-center px-3 rounded-lg border text-xs font-mono whitespace-nowrap shrink-0 transition-colors duration-150 hover:bg-[var(--surface-raised)]"
              style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)', color: 'var(--text-secondary)' }}
            >
              {item.label}
            </a>
          ))}
        </div>

        <div className="grid lg:grid-cols-[248px_1fr] gap-10 lg:gap-12">
          {/* Sticky Categorized Left Sidebar */}
          <aside aria-label="Documentation sections" className="hidden lg:block lg:sticky lg:top-20 lg:self-start">
            <div className="aether-card p-4">
              {NAV_GROUPS.map((group, groupIndex) => (
                <div key={group.category} className={groupIndex > 0 ? 'mt-6' : ''}>
                  <p
                    className="px-2.5 text-xs font-medium mb-2"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {group.category}
                  </p>
                  <ul className="space-y-1">
                    {group.items.map((section) => {
                      const Icon = section.icon;
                      return (
                        <li key={section.id}>
                          <a
                            href={`#${section.id}`}
                            className="h-9 flex items-center justify-between gap-2 px-2.5 rounded-lg text-[13px] transition-colors duration-150 hover:bg-[var(--surface-raised)] hover:text-[var(--text-primary)]"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            <span className="flex items-center gap-2.5 truncate">
                              <Icon
                                className="w-4 h-4 shrink-0"
                                strokeWidth={1.5}
                                style={{ color: 'var(--text-muted)' }}
                                aria-hidden="true"
                              />
                              <span className="truncate">{section.label}</span>
                            </span>
                            {section.badge && (
                              <span
                                className="text-[11px] font-mono shrink-0"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                {section.badge}
                              </span>
                            )}
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}

              <div
                className="mt-6 rounded-xl border p-3.5"
                style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-main)' }}
              >
                <p className="text-xs font-medium mb-1" style={{ color: 'var(--text-primary)' }}>
                  Bonus token reserve
                </p>
                <p className="text-xs leading-relaxed mb-2.5" style={{ color: 'var(--text-muted)' }}>
                  Verify your Telegram handle in Rewards for 50M non-expiring bonus tokens.
                </p>
                <Link
                  href="/dashboard/rewards"
                  className="inline-flex items-center gap-1 text-xs font-medium transition-colors duration-150 hover:opacity-80"
                  style={{ color: 'var(--accent)' }}
                >
                  Open rewards
                  <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                </Link>
              </div>
            </div>
          </aside>

          {/* Main Documentation Content */}
          <div className="min-w-0 space-y-8">
            <Section
              id="quickstart"
              eyebrow="Getting started"
              title="Quickstart & SDK integration"
              icon={Terminal}
            >
              <p>
                Aether is a drop-in replacement for both OpenAI and Anthropic SDKs. Swap your base URL and API key. Your existing prompts, tool definitions, and streaming handlers work without changing application logic.
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 my-4">
                <div
                  className="rounded-xl border p-4"
                  style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}
                >
                  <div className="text-xs font-mono mb-1" style={{ color: 'var(--accent)' }}>
                    01 · TypeScript / Node.js
                  </div>
                  <p className="text-xs mb-3" style={{ color: 'var(--text-muted)' }}>
                    Works with the official <code className="font-mono">openai</code> npm package and TypeScript SDKs.
                  </p>
                  <CodeBlock code={authNode} language="javascript" label="TypeScript" />
                </div>

                <div
                  className="rounded-xl border p-4"
                  style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}
                >
                  <div className="text-xs font-mono mb-1" style={{ color: 'var(--accent)' }}>
                    02 · Python SDK
                  </div>
                  <p className="text-xs mb-3" style={{ color: 'var(--text-muted)' }}>
                    Works with <code className="font-mono">pip install openai</code>, LangChain, or LlamaIndex.
                  </p>
                  <CodeBlock code={authPython} language="python" label="Python" />
                </div>
              </div>

              <div
                className="rounded-xl border p-4"
                style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}
              >
                <div className="text-xs font-mono mb-1" style={{ color: 'var(--accent)' }}>
                  03 · Anthropic CLI and IDE tools
                </div>
                <p className="text-xs mb-3" style={{ color: 'var(--text-muted)' }}>
                  Point Anthropic-native clients directly at the <code className="font-mono">/api/v1/messages</code> wire adapter:
                </p>
                <CodeBlock code={claudeCodeEnv} language="bash" label="Shell environment" />
              </div>
            </Section>

            <Section
              id="authentication"
              eyebrow="Security"
              title="Authentication"
              icon={KeyRound}
            >
              <p>
                Every gateway request requires an API key created in your{' '}
                <Link href="/dashboard/api-keys" className="underline" style={{ color: 'var(--accent)' }}>
                  Dashboard API keys
                </Link>{' '}
                page. Keys use the prefix <code className="font-mono text-[13px]">aether_live_</code>.
              </p>
              <p>
                Only the SHA-256 hash of your secret is stored. Pass your key via either{' '}
                <code className="font-mono text-[13px]">Authorization: Bearer aether_live_...</code> or{' '}
                <code className="font-mono text-[13px]">x-api-key: aether_live_...</code>.
              </p>
              <CodeBlock code={authCurl} language="bash" label="Verify API key" />
            </Section>

            <Section
              id="base-url"
              eyebrow="Configuration"
              title="Base URL & wire formats"
              icon={Terminal}
            >
              <p>
                All v1 endpoints live under a single base URL:
              </p>
              <CodeBlock
                code={`OPENAI_BASE_URL="${siteUrl}/api/v1"\nOPENAI_API_KEY="aether_live_your_key_here"`}
                language="bash"
                label=".env"
              />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                <div className="rounded-xl border p-4" style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}>
                  <div className="font-mono text-xs font-medium" style={{ color: 'var(--accent)' }}>POST /chat/completions</div>
                  <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>OpenAI Chat Completions wire format (streaming, tools, vision).</p>
                </div>
                <div className="rounded-xl border p-4" style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}>
                  <div className="font-mono text-xs font-medium" style={{ color: 'var(--accent)' }}>POST /messages</div>
                  <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>Anthropic Messages v1 wire format (system blocks, base64 images).</p>
                </div>
                <div className="rounded-xl border p-4" style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}>
                  <div className="font-mono text-xs font-medium" style={{ color: 'var(--accent)' }}>GET /models</div>
                  <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>Live deduplicated catalogue with pricing, context windows, and capabilities.</p>
                </div>
              </div>
            </Section>

            <DocsTryIt
              siteUrl={siteUrl}
              initialModels={liveModels}
              catalogOnline={catalogOnline}
            />

            <Section
              id="chat"
              eyebrow="Text & reasoning"
              title="Chat completions"
              icon={Layers}
              method="POST"
              endpoint="/api/v1/chat/completions"
            >
              <p>
                Accepts the standard OpenAI request payload including <code className="font-mono text-[13px]">model</code>,{' '}
                <code className="font-mono text-[13px]">messages</code>, <code className="font-mono text-[13px]">temperature</code>,{' '}
                <code className="font-mono text-[13px]">max_tokens</code>, <code className="font-mono text-[13px]">stream</code>, and{' '}
                <code className="font-mono text-[13px]">tools</code>.
              </p>
              <CodeBlock code={chatCurl} language="bash" label="cURL request" />
              <CodeBlock code={chatResponse} language="json" label="200 OK response" />
              <p>
                When automatic failover substitutes a backup model of the same capability tier, the response includes the header{' '}
                <code className="font-mono text-[13px]">x-aether-substitute: 1</code>.
              </p>
            </Section>

            <Section
              id="messages"
              eyebrow="Text & reasoning"
              title="Anthropic Messages API"
              icon={Layers}
              method="POST"
              endpoint="/api/v1/messages"
            >
              <p>
                Native Anthropic Messages protocol support. Send your key in <code className="font-mono text-[13px]">x-api-key</code> or{' '}
                <code className="font-mono text-[13px]">Authorization: Bearer</code>. Supports system prompts, multi-turn messages, image content blocks, and SSE streaming.
              </p>
              <CodeBlock code={messagesCurl} language="bash" label="cURL request" />
              <CodeBlock code={messagesResponse} language="json" label="200 OK response" />
            </Section>

            <Section
              id="models"
              eyebrow="Catalogue discovery"
              title="Models catalogue"
              icon={BookOpen}
              method="GET"
              endpoint="/api/v1/models"
            >
              <p>
                Returns every published model on the gateway along with context window size, per-million token rates, maker metadata, and modality capabilities.
              </p>
              <CodeBlock
                code={JSON.stringify(
                  {
                    object: 'list',
                    data: [
                      {
                        id: primaryLiveModel?.slug || 'auto',
                        object: 'model',
                        owned_by: 'aether',
                        aether: {
                          name: primaryLiveModel?.name || 'Active catalogue model',
                          vendor: primaryLiveModel?.vendor || 'Aether',
                          kind: primaryLiveModel?.kind || 'chat',
                          context_window: primaryLiveModel?.contextWindow || 131072,
                          free: primaryLiveModel?.isFree ?? true,
                        },
                      },
                    ],
                  },
                  null,
                  2
                )}
                language="json"
                label="GET /api/v1/models"
              />
            </Section>

            <Section
              id="streaming"
              eyebrow="Real-time events"
              title="Server-sent streaming"
              icon={Code2}
            >
              <p>
                Pass <code className="font-mono text-[13px]">&quot;stream&quot;: true</code> to receive low-latency token deltas over Server-Sent Events (<code className="font-mono text-[13px]">text/event-stream</code>), terminating with <code className="font-mono text-[13px]">data: [DONE]</code>.
              </p>
              <CodeBlock code={streamCurl} language="bash" label="Streaming request" />
              <CodeBlock code={streamOutput} language="text" label="SSE event stream" />
            </Section>

            <Section
              id="images"
              eyebrow="Multimodal API"
              title="Image generation"
              icon={BookOpen}
              method="POST"
              endpoint="/api/v1/images/generations"
            >
              <p>
                Generate high-resolution images with <code className="font-mono text-[13px]">model</code>, <code className="font-mono text-[13px]">prompt</code>, <code className="font-mono text-[13px]">n</code> (1–4), and <code className="font-mono text-[13px]">size</code>. Returns base64-encoded PNG/WebP payloads in <code className="font-mono text-[13px]">data[].b64_json</code>.
              </p>
              <CodeBlock code={imageCurl} language="bash" label="Image generation request" />
              <CodeBlock code={imageResponse} language="json" label="Image generation response" />
            </Section>

            <Section
              id="audio"
              eyebrow="Multimodal API"
              title="Audio speech & transcription"
              icon={Terminal}
              method="POST"
              endpoint="/api/v1/audio/speech & /transcriptions"
            >
              <p>
                Synthesize speech with <code className="font-mono text-[13px]">POST /api/v1/audio/speech</code> (mp3, opus, aac, flac, wav, pcm) or transcribe audio files with <code className="font-mono text-[13px]">POST /api/v1/audio/transcriptions</code>.
              </p>
              <CodeBlock code={speechCurl} language="bash" label="Text-to-speech" />
              <CodeBlock code={transcribeCurl} language="bash" label="Audio transcription" />
            </Section>

            <Section
              id="video"
              eyebrow="Multimodal API"
              title="Video generation"
              icon={Cpu}
              method="POST"
              endpoint="/api/v1/videos/generations"
            >
              <p>
                Submit asynchronous video synthesis jobs. Returns a job ticket immediately that you can poll until completion.
              </p>
              <CodeBlock code={videoCurl} language="bash" label="Video generation request" />
              <CodeBlock code={videoResponse} language="json" label="Job queued response" />
            </Section>

            <Section
              id="auto"
              eyebrow="Automatic routing"
              title="Auto routing & failover"
              icon={Gauge}
            >
              <p>
                Pass <code className="font-mono text-[13px]">&quot;model&quot;: &quot;auto&quot;</code> and the gateway inspects your payload to pick a model. Image inputs go to vision models, complex analytical prompts go to reasoning models, and general prompts go to balanced models.
              </p>
              <p>
                If an upstream provider experiences a rate-limit or 5xx error, the gateway retries across backup providers serving the same model before falling back to an equivalent model tier.
              </p>
            </Section>

            <Section
              id="errors"
              eyebrow="Diagnostics"
              title="Status codes & error contract"
              icon={AlertCircle}
            >
              <p>
                When a model or request fails, the gateway returns a structured JSON error envelope:
              </p>
              <CodeBlock
                code={`{
  "error": {
    "message": "Your monthly token allowance for this plan is used up.",
    "type": "insufficient_quota",
    "code": "insufficient_quota"
  },
  "usage": {
    "plan": "free",
    "monthly_tokens": 1000000,
    "used_tokens": 1000000,
    "remaining_tokens": 0
  }
}`}
                language="json"
                label="Error envelope"
              />
              <div className="aether-card overflow-hidden mt-4">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left" style={{ borderBottom: '1px solid var(--border-color)', background: 'var(--surface-raised)' }}>
                      <th className="px-4 py-3 font-mono text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                        HTTP
                      </th>
                      <th className="px-4 py-3 font-mono text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                        Error type
                      </th>
                      <th className="px-4 py-3 font-mono text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                        Description
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {errorsTable.map((row) => (
                      <tr key={row.code} style={{ borderTop: '1px solid var(--border-subtle)' }}>
                        <td className="px-4 py-3 font-mono text-xs font-medium tabular-nums" style={{ color: 'var(--accent)' }}>
                          {row.code}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs" style={{ color: 'var(--text-primary)' }}>
                          {row.name}
                        </td>
                        <td className="px-4 py-3 text-xs sm:text-sm" style={{ color: 'var(--text-secondary)' }}>
                          {row.what}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Section>

            <Section
              id="limits"
              eyebrow="Fair use & billing"
              title="Quotas, wallet pool & rate limits"
              icon={CheckCircle2}
            >
              <p>
                Every Free account starts with <strong>10,000,000 sign-up tokens</strong> alongside a <strong>1,000,000 daily token ceiling</strong> (resetting at 00:00 UTC). Bonus tokens claimed via Telegram verification (<strong>+50,000,000 tokens</strong>) or referrals (<strong>+5,000,000 tokens</strong> per invite) are added to your non-expiring free-tier bonus reserve.
              </p>
              <p>
                Adding a pay-as-you-go <strong>USD wallet balance</strong> or subscribing to a paid plan opens all metered models (billed against your funded balance or monthly allowance) and raises throughput from <strong>20 to 30 requests per minute</strong>. Requests past the rolling 60-second window return HTTP 429 with a <code className="font-mono text-[13px]">Retry-After</code> header.
              </p>
            </Section>
          </div>
        </div>
      </div>
    </GatewayShell>
  );
}

function Section({
  id,
  eyebrow,
  title,
  icon: Icon,
  method,
  endpoint,
  children,
}: {
  id: string;
  eyebrow: string;
  title: string;
  icon: typeof KeyRound;
  method?: 'GET' | 'POST';
  endpoint?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-24 aether-card p-6 sm:p-8">
      <div
        className="flex flex-wrap items-center justify-between gap-3 mb-4 pb-4"
        style={{ borderBottom: '1px solid var(--border-subtle)' }}
      >
        <div>
          <p className="text-xs font-mono mb-1" style={{ color: 'var(--accent)' }}>
            {eyebrow}
          </p>
          <div className="flex items-center gap-2.5">
            <Icon className="w-4 h-4 shrink-0" strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
            <h2 className="font-display text-xl sm:text-2xl font-medium tracking-[-0.015em]">{title}</h2>
          </div>
        </div>

        {method && endpoint && (
          <div
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border font-mono text-xs"
            style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}
          >
            <span
              className="font-medium"
              style={{
                color: method === 'POST' ? 'var(--accent)' : 'var(--success)',
              }}
            >
              {method}
            </span>
            <span style={{ color: 'var(--text-primary)' }}>{endpoint}</span>
          </div>
        )}
      </div>

      <div
        className="space-y-4 text-[14.5px] sm:text-[15px] leading-relaxed"
        style={{ color: 'var(--text-secondary)' }}
      >
        {children}
      </div>
    </section>
  );
}
