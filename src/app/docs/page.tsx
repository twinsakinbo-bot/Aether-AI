import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  KeyRound,
  Terminal,
  Layers,
  AlertCircle,
  Gauge,
  Sparkles,
  Code2,
  Cpu,
  CheckCircle2,
} from 'lucide-react';
import { GatewayShell } from '@/components/site/GatewayShell';
import { CodeBlock } from '@/components/gateway/CodeBlock';
import { SITE_URL } from '@/lib/config/site';

export const metadata = {
  title: 'Developer Documentation · Aether AI Gateway',
  description:
    'Complete developer documentation and API reference for the Aether AI gateway: OpenAI & Anthropic wire compatibility, streaming, multimodal endpoints, failover routing, and rate limits.',
};

const NAV_GROUPS = [
  {
    category: 'GETTING STARTED',
    items: [
      { id: 'quickstart', label: 'Quickstart & SDKs', icon: Sparkles },
      { id: 'authentication', label: 'Authentication', icon: KeyRound },
      { id: 'base-url', label: 'Base URL & Wire Formats', icon: Terminal },
    ],
  },
  {
    category: 'TEXT & REASONING',
    items: [
      { id: 'chat', label: 'Chat Completions', icon: Layers, badge: 'POST' },
      { id: 'messages', label: 'Anthropic Messages', icon: Layers, badge: 'POST' },
      { id: 'models', label: 'List Models', icon: BookOpen, badge: 'GET' },
      { id: 'streaming', label: 'Server-Sent Streaming', icon: Code2 },
    ],
  },
  {
    category: 'MULTIMODAL API',
    items: [
      { id: 'images', label: 'Image Generation', icon: BookOpen, badge: 'POST' },
      { id: 'audio', label: 'Speech & Transcription', icon: Terminal, badge: 'POST' },
      { id: 'video', label: 'Video Generation', icon: Cpu, badge: 'POST' },
    ],
  },
  {
    category: 'ROUTING & RELIABILITY',
    items: [
      { id: 'auto', label: 'Auto Routing & Failover', icon: Gauge },
      { id: 'errors', label: 'Status Codes & Errors', icon: AlertCircle },
      { id: 'limits', label: 'Quotas & Rate Limits', icon: CheckCircle2 },
    ],
  },
];

export default function DocsPage() {
  const siteUrl = SITE_URL;

  const authCurl = `curl ${siteUrl}/api/v1/models \\
  -H "Authorization: Bearer aether_live_your_key_here"`;

  const authNode = `import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "${siteUrl}/api/v1",
  apiKey: process.env.AETHER_API_KEY,
});

const response = await client.chat.completions.create({
  model: "aether-llama-3-3-70b",
  messages: [{ role: "user", content: "Explain distributed consensus in 3 bullet points." }],
});`;

  const authPython = `from openai import OpenAI
import os

client = OpenAI(
    base_url="${siteUrl}/api/v1",
    api_key=os.environ["AETHER_API_KEY"],
)

chat = client.chat.completions.create(
    model="aether-llama-3-3-70b",
    messages=[{"role": "user", "content": "Hello from Python!"}],
)`;

  const claudeCodeEnv = `export ANTHROPIC_BASE_URL="${siteUrl}/api/v1"
export ANTHROPIC_API_KEY="aether_live_your_key_here"`;

  const chatCurl = `curl ${siteUrl}/api/v1/chat/completions \\
  -H "Authorization: Bearer aether_live_your_key_here" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "aether-llama-3-3-70b",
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
  "model": "aether-llama-3-3-70b",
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
    "model": "aether-llama-3-3-70b",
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
  "model": "aether-llama-3-3-70b",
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
      <div className="py-10 sm:py-16">
        {/* Top Developer Hub Header */}
        <div
          className="rounded-3xl border p-6 sm:p-10 mb-10"
          style={{
            borderColor: 'color-mix(in srgb, var(--accent) 28%, var(--border-color))',
            background:
              'radial-gradient(900px circle at 95% 0%, var(--accent-subtle), transparent 65%), var(--bg-surface)',
          }}
        >
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div>
              <div
                className="inline-flex items-center gap-2 px-3 py-1 rounded-full border text-[11px] font-mono uppercase tracking-wider mb-3.5"
                style={{
                  borderColor: 'color-mix(in srgb, var(--accent) 35%, var(--border-color))',
                  background: 'var(--accent-subtle)',
                  color: 'var(--accent)',
                }}
              >
                <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                Developer Reference · v1 Wire Contract
              </div>
              <h1 className="font-display text-3xl sm:text-5xl font-semibold tracking-tight leading-[1.06]">
                Aether Gateway Docs
              </h1>
              <p
                className="text-sm sm:text-base leading-relaxed mt-3 max-w-[66ch]"
                style={{ color: 'var(--text-secondary)' }}
              >
                One unified gateway speaking both standard wire formats the AI ecosystem runs on. Point any OpenAI SDK at{' '}
                <code className="font-mono text-[13px] px-1.5 py-0.5 rounded" style={{ background: 'var(--bg-main)', color: 'var(--accent)' }}>
                  /api/v1/chat/completions
                </code>{' '}
                or any Anthropic client at{' '}
                <code className="font-mono text-[13px] px-1.5 py-0.5 rounded" style={{ background: 'var(--bg-main)', color: 'var(--accent)' }}>
                  /api/v1/messages
                </code>{' '}
                and get instant multi-provider failover, unified token metering, and multimodal generation.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <Link
                href="/dashboard/api-keys"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold transition-opacity hover:opacity-90"
                style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
              >
                Get API Key
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
              <Link
                href="/playground"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border text-xs font-semibold transition-colors hover:bg-[var(--accent-subtle)]"
                style={{ borderColor: 'var(--border-color)', color: 'var(--text-primary)' }}
              >
                Open Playground
              </Link>
            </div>
          </div>

          {/* Mobile Horizontal Jump Bar */}
          <div className="flex lg:hidden items-center gap-2 overflow-x-auto no-scrollbar mt-6 pt-4" style={{ borderTop: '1px solid var(--border-subtle)' }}>
            {NAV_GROUPS.flatMap((g) => g.items).map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                className="px-3 py-1.5 rounded-lg border text-xs font-mono whitespace-nowrap shrink-0 transition-colors hover:bg-[var(--accent-subtle)]"
                style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)', color: 'var(--text-secondary)' }}
              >
                {item.label}
              </a>
            ))}
          </div>
        </div>

        <div className="grid lg:grid-cols-[250px_1fr] gap-10 lg:gap-12">
          {/* Sticky Categorized Left Sidebar (Mintlify / xKiro Docs style) */}
          <aside aria-label="Documentation sections" className="hidden lg:block lg:sticky lg:top-24 lg:self-start">
            <div
              className="rounded-2xl border p-4 space-y-6"
              style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
            >
              {NAV_GROUPS.map((group) => (
                <div key={group.category}>
                  <p
                    className="px-2.5 text-[10px] font-mono font-semibold uppercase tracking-widest mb-2"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {group.category}
                  </p>
                  <ul className="space-y-0.5">
                    {group.items.map((section) => {
                      const Icon = section.icon;
                      return (
                        <li key={section.id}>
                          <a
                            href={`#${section.id}`}
                            className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-[13px] font-medium transition-colors hover:bg-[var(--bg-main)]"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            <span className="flex items-center gap-2 truncate">
                              <Icon className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} aria-hidden="true" />
                              <span className="truncate">{section.label}</span>
                            </span>
                            {section.badge && (
                              <span
                                className="text-[9px] font-mono font-semibold px-1.5 py-0.5 rounded shrink-0"
                                style={{
                                  background: section.badge === 'POST' ? 'var(--accent-subtle)' : 'var(--success-subtle)',
                                  color: section.badge === 'POST' ? 'var(--accent)' : 'var(--success)',
                                }}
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
                className="rounded-xl border p-3.5"
                style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-main)' }}
              >
                <p className="text-xs font-medium mb-1" style={{ color: 'var(--text-primary)' }}>
                  Need +50M Free Tokens?
                </p>
                <p className="text-[11px] leading-relaxed mb-2.5" style={{ color: 'var(--text-muted)' }}>
                  Verify your Telegram handle in Rewards to unlock 50M non-expiring bonus tokens immediately.
                </p>
                <Link
                  href="/dashboard/rewards"
                  className="inline-flex items-center gap-1 text-xs font-semibold"
                  style={{ color: 'var(--accent)' }}
                >
                  Claim in Rewards
                  <ArrowRight className="w-3 h-3" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </aside>

          {/* Main Documentation Content */}
          <div className="min-w-0 space-y-12">
            {/* Quickstart & SDKs */}
            <Section
              id="quickstart"
              eyebrow="GETTING STARTED"
              title="Quickstart & SDK Integration"
              icon={Sparkles}
            >
              <p>
                Aether is a drop-in replacement for both OpenAI and Anthropic SDKs. Swap your base URL and API key. Your existing prompts, tool definitions, and streaming handlers work without changing application logic.
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 my-4">
                <div
                  className="rounded-2xl border p-4"
                  style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
                >
                  <div className="text-xs font-mono uppercase tracking-wider mb-1" style={{ color: 'var(--accent)' }}>
                    01 · TypeScript / Node.js
                  </div>
                  <p className="text-xs mb-3" style={{ color: 'var(--text-muted)' }}>
                    Works with the official <code className="font-mono">openai</code> npm package &amp; standard TypeScript SDKs.
                  </p>
                  <CodeBlock code={authNode} language="javascript" label="TypeScript" />
                </div>

                <div
                  className="rounded-2xl border p-4"
                  style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
                >
                  <div className="text-xs font-mono uppercase tracking-wider mb-1" style={{ color: 'var(--accent)' }}>
                    02 · Python SDK
                  </div>
                  <p className="text-xs mb-3" style={{ color: 'var(--text-muted)' }}>
                    Works with <code className="font-mono">pip install openai</code> or LangChain / LlamaIndex.
                  </p>
                  <CodeBlock code={authPython} language="python" label="Python" />
                </div>
              </div>

              <div
                className="rounded-2xl border p-4"
                style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
              >
                <div className="text-xs font-mono uppercase tracking-wider mb-1" style={{ color: 'var(--accent)' }}>
                  03 · Claude Code / Anthropic CLI & IDE Tools
                </div>
                <p className="text-xs mb-3" style={{ color: 'var(--text-muted)' }}>
                  Point Anthropic-native tools directly at our <code className="font-mono">/api/v1/messages</code> wire adapter:
                </p>
                <CodeBlock code={claudeCodeEnv} language="bash" label="Shell Environment" />
              </div>
            </Section>

            {/* Authentication */}
            <Section
              id="authentication"
              eyebrow="SECURITY"
              title="Authentication"
              icon={KeyRound}
            >
              <p>
                Every gateway request requires an API key created in your{' '}
                <Link href="/dashboard/api-keys" className="underline" style={{ color: 'var(--accent)' }}>
                  Dashboard → API Keys
                </Link>{' '}
                tab. Keys are prefixed with <code className="font-mono text-[13px]">aether_live_</code>.
              </p>
              <p>
                For security, only the SHA-256 hash of your secret is persisted in our database. Pass your key via either{' '}
                <code className="font-mono text-[13px]">Authorization: Bearer aether_live_...</code> or{' '}
                <code className="font-mono text-[13px]">x-api-key: aether_live_...</code>.
              </p>
              <CodeBlock code={authCurl} language="bash" label="Verify API Key" />
            </Section>

            {/* Base URL */}
            <Section
              id="base-url"
              eyebrow="CONFIGURATION"
              title="Base URL & Wire Formats"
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
                <div className="rounded-xl border p-3.5" style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}>
                  <div className="font-mono text-xs font-semibold" style={{ color: 'var(--accent)' }}>POST /chat/completions</div>
                  <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>OpenAI Chat Completions wire format (streaming, tools, vision).</p>
                </div>
                <div className="rounded-xl border p-3.5" style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}>
                  <div className="font-mono text-xs font-semibold" style={{ color: 'var(--accent)' }}>POST /messages</div>
                  <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>Anthropic Messages v1 wire format (system blocks, base64 images).</p>
                </div>
                <div className="rounded-xl border p-3.5" style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}>
                  <div className="font-mono text-xs font-semibold" style={{ color: 'var(--accent)' }}>GET /models</div>
                  <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>Live deduplicated catalog with pricing, context windows & capabilities.</p>
                </div>
              </div>
            </Section>

            {/* Chat Completions */}
            <Section
              id="chat"
              eyebrow="TEXT & REASONING"
              title="Chat Completions"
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
              <CodeBlock code={chatCurl} language="bash" label="cURL Request" />
              <CodeBlock code={chatResponse} language="json" label="200 OK Response" />
              <p>
                When automatic failover substitutes a backup model of the same capability tier, the response includes the header{' '}
                <code className="font-mono text-[13px]">x-aether-substitute: 1</code> so your observability pipeline knows a fallback occurred.
              </p>
            </Section>

            {/* Anthropic Messages */}
            <Section
              id="messages"
              eyebrow="TEXT & REASONING"
              title="Anthropic Messages API"
              icon={Layers}
              method="POST"
              endpoint="/api/v1/messages"
            >
              <p>
                Native Anthropic Messages protocol support. Send your key in <code className="font-mono text-[13px]">x-api-key</code> or{' '}
                <code className="font-mono text-[13px]">Authorization: Bearer</code>. Supports system prompts, multi-turn messages, image content blocks, and SSE streaming.
              </p>
              <CodeBlock code={messagesCurl} language="bash" label="cURL Request" />
              <CodeBlock code={messagesResponse} language="json" label="200 OK Response" />
            </Section>

            {/* Models */}
            <Section
              id="models"
              eyebrow="CATALOG DISCOVERY"
              title="Models Catalog"
              icon={BookOpen}
              method="GET"
              endpoint="/api/v1/models"
            >
              <p>
                Returns every published model on the gateway along with context window size, per-million token rates, maker metadata, and modality capabilities.
              </p>
              <CodeBlock
                code={`{
  "object": "list",
  "data": [
    {
      "id": "aether-llama-3-3-70b",
      "object": "model",
      "owned_by": "aether",
      "aether": {
        "name": "Llama 3.3 70b",
        "vendor": "Meta",
        "tier": "balanced",
        "capabilities": ["chat", "tools"],
        "context_window": 131072,
        "input_price_per_million": 0.59,
        "output_price_per_million": 0.79,
        "free": false
      }
    }
  ]
}`}
                language="json"
                label="GET /api/v1/models"
              />
            </Section>

            {/* Streaming */}
            <Section
              id="streaming"
              eyebrow="REAL-TIME EVENTS"
              title="Server-Sent Streaming"
              icon={Code2}
            >
              <p>
                Pass <code className="font-mono text-[13px]">"stream": true</code> to receive low-latency token deltas over Server-Sent Events (<code className="font-mono text-[13px]">text/event-stream</code>), terminating with <code className="font-mono text-[13px]">data: [DONE]</code>.
              </p>
              <CodeBlock code={streamCurl} language="bash" label="Streaming Request" />
              <CodeBlock code={streamOutput} language="text" label="SSE Event Stream" />
            </Section>

            {/* Images */}
            <Section
              id="images"
              eyebrow="MULTIMODAL API"
              title="Image Generation"
              icon={BookOpen}
              method="POST"
              endpoint="/api/v1/images/generations"
            >
              <p>
                Generate high-resolution images with <code className="font-mono text-[13px]">model</code>, <code className="font-mono text-[13px]">prompt</code>, <code className="font-mono text-[13px]">n</code> (1–4), and <code className="font-mono text-[13px]">size</code>. Returns base64-encoded PNG/WebP payloads in <code className="font-mono text-[13px]">data[].b64_json</code>.
              </p>
              <CodeBlock code={imageCurl} language="bash" label="Image Generation Request" />
              <CodeBlock code={imageResponse} language="json" label="Image Generation Response" />
            </Section>

            {/* Audio */}
            <Section
              id="audio"
              eyebrow="MULTIMODAL API"
              title="Audio Speech & Transcription"
              icon={Terminal}
              method="POST"
              endpoint="/api/v1/audio/speech & /transcriptions"
            >
              <p>
                Synthesize natural speech with <code className="font-mono text-[13px]">POST /api/v1/audio/speech</code> (supports mp3, opus, aac, flac, wav, pcm) or transcribe audio files with <code className="font-mono text-[13px]">POST /api/v1/audio/transcriptions</code>.
              </p>
              <CodeBlock code={speechCurl} language="bash" label="Text-to-Speech" />
              <CodeBlock code={transcribeCurl} language="bash" label="Audio Transcription" />
            </Section>

            {/* Video */}
            <Section
              id="video"
              eyebrow="MULTIMODAL API"
              title="Video Generation"
              icon={Cpu}
              method="POST"
              endpoint="/api/v1/videos/generations"
            >
              <p>
                Submit asynchronous video synthesis jobs. Returns a job ticket immediately that you can poll until completion.
              </p>
              <CodeBlock code={videoCurl} language="bash" label="Video Generation Request" />
              <CodeBlock code={videoResponse} language="json" label="Job Queued Response" />
            </Section>

            {/* Auto Routing */}
            <Section
              id="auto"
              eyebrow="INTELLIGENT ROUTER"
              title="Automatic Routing & Failover"
              icon={Gauge}
            >
              <p>
                Pass <code className="font-mono text-[13px]">"model": "auto"</code> and the gateway inspects your payload to pick a model for it. Image inputs go to vision models, complex analytical prompts go to reasoning models, and everyday prompts go to low-latency balanced models.
              </p>
              <p>
                If an upstream provider experiences a rate-limit or 5xx error, the gateway transparently retries across backup providers serving the same model before falling back to an equivalent model tier.
              </p>
            </Section>

            {/* Errors */}
            <Section
              id="errors"
              eyebrow="DIAGNOSTICS"
              title="Status Codes & Error Contract"
              icon={AlertCircle}
            >
              <p>
                When a model or request fails, the gateway returns a structured JSON error envelope with clear diagnostic codes:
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
                label="Error Envelope"
              />
              <div
                className="rounded-2xl border overflow-hidden mt-4"
                style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
              >
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left" style={{ borderBottom: '1px solid var(--border-color)', background: 'var(--bg-main)' }}>
                      <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                        HTTP
                      </th>
                      <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                        Error Type
                      </th>
                      <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                        Description
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {errorsTable.map((row) => (
                      <tr key={row.code} style={{ borderTop: '1px solid var(--border-subtle)' }}>
                        <td className="px-4 py-3 font-mono text-xs font-semibold tabular-nums" style={{ color: 'var(--accent)' }}>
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

            {/* Limits */}
            <Section
              id="limits"
              eyebrow="FAIR USE & BILLING"
              title="Quotas, Wallet Pool & Rate Limits"
              icon={CheckCircle2}
            >
              <p>
                Every Free account starts with <strong>10,000,000 sign-up tokens</strong> alongside a <strong>1,000,000 daily token ceiling</strong> (resetting at 00:00 UTC). Any bonus tokens claimed via Telegram verification (<strong>+50,000,000 tokens</strong>) or referrals (<strong>+5,000,000 tokens</strong> per friend) are added to your non-expiring free-tier bonus reserve.
              </p>
              <p>
                Adding a pay-as-you-go <strong>USD wallet balance</strong> or subscribing to a paid plan unlocks access to all metered models (billed cleanly against your funded balance or monthly allowance) and increases throughput from <strong>20 to 30 requests per minute</strong>. Requests past the rolling 60-second window return HTTP 429 with a <code className="font-mono text-[13px]">Retry-After</code> header.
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
    <section
      id={id}
      className="scroll-mt-24 rounded-3xl border p-6 sm:p-8"
      style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4 pb-4" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
        <div>
          <p className="text-[10px] font-mono uppercase tracking-widest mb-1" style={{ color: 'var(--accent)' }}>
            {eyebrow}
          </p>
          <div className="flex items-center gap-2.5">
            <Icon className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} aria-hidden="true" />
            <h2 className="font-display text-xl sm:text-2xl font-semibold tracking-tight">{title}</h2>
          </div>
        </div>

        {method && endpoint && (
          <div
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border font-mono text-xs"
            style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}
          >
            <span
              className="px-1.5 py-0.5 rounded text-[10px] font-semibold"
              style={{
                background: method === 'POST' ? 'var(--accent-subtle)' : 'var(--success-subtle)',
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
