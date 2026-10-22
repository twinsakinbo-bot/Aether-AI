import Link from 'next/link';
import { ArrowRight, BookOpen, KeyRound, Terminal, Layers, AlertCircle, Gauge } from 'lucide-react';
import { GatewayShell } from '@/components/site/GatewayShell';
import { CodeBlock } from '@/components/gateway/CodeBlock';

export const metadata = {
  title: 'Documentation',
  description:
    'API reference for the Aether gateway: authentication, chat completions, model selection, streaming, errors, and limits.',
};

/**
 * The API documentation.
 *
 * A single page rather than a route tree, because the whole surface is small
 * enough to fit on one scroll. The navigation jumps between sections.
 */

const SECTIONS = [
  { id: 'authentication', label: 'Authentication', icon: KeyRound },
  { id: 'base-url', label: 'Base URL', icon: Terminal },
  { id: 'chat', label: 'Chat completions', icon: Layers },
  { id: 'models', label: 'Models', icon: BookOpen },
  { id: 'auto', label: 'Automatic routing', icon: Gauge },
  { id: 'streaming', label: 'Streaming', icon: Terminal },
  { id: 'errors', label: 'Errors', icon: AlertCircle },
  { id: 'limits', label: 'Limits', icon: Gauge },
];

export default function DocsPage() {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://obasi-ai.vercel.app';

  const authCurl = `curl ${siteUrl}/api/v1/models \\
  -H "Authorization: Bearer aether_live_your_key_here"`;

  const authNode = `import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "${siteUrl}/api/v1",
  apiKey: process.env.AETHER_API_KEY,
});

const models = await client.models.list();`;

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

  const streamOutput = `data: {"id":"aether-2f3c","object":"chat.completion.chunk","choices":[{"index":0,"delta":{"content":"Layers"}]}

data: {"id":"aether-2f3c","object":"chat.completion.chunk","choices":[{"index":0,"delta":{"content":" of"}]}

data: {"id":"aether-2f3c","object":"chat.completion.chunk","choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}

data: [DONE]`;

  const errorsTable = [
    { code: '400', name: 'invalid_request_error', what: 'The body is malformed or `messages` is empty.' },
    { code: '401', name: 'authentication_error', what: 'The key is missing, revoked, or wrong.' },
    { code: '402', name: 'insufficient_quota', what: 'The plan token allowance for this period is used up.' },
    { code: '404', name: 'model_not_found', what: 'The model id is not in the published catalogue.' },
    { code: '429', name: 'rate_limit_error', what: 'Too many requests in a short window.' },
    { code: '502', name: 'upstream_error', what: 'Every provider failed for the request.' },
  ];

  return (
    <GatewayShell>
      <div className="py-12 sm:py-16">
        <div className="max-w-3xl mb-10">
          <p
            className="text-[11px] font-mono uppercase tracking-wider mb-3"
            style={{ color: 'var(--accent)' }}
          >
            Documentation
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight mb-3">
            The gateway API
          </h1>
          <p className="text-sm sm:text-base leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            One OpenAI-shaped endpoint in front of every backend we run. Change the base
            URL and the key in your existing code and it keeps working.
          </p>
        </div>

        <div className="grid lg:grid-cols-[220px_1fr] gap-10 lg:gap-14">
          {/* ------------------------------------------------------- nav */}
          <nav aria-label="Documentation sections" className="lg:sticky lg:top-24 lg:self-start">
            <ul className="space-y-1">
              {SECTIONS.map((section) => {
                const Icon = section.icon;
                return (
                  <li key={section.id}>
                    <a
                      href={`#${section.id}`}
                      className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-sm transition-colors hover:opacity-70"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <Icon className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
                      {section.label}
                    </a>
                  </li>
                );
              })}
            </ul>

            <div
              className="mt-8 rounded-xl border p-4"
              style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
            >
              <p className="text-[13px] leading-relaxed mb-3" style={{ color: 'var(--text-secondary)' }}>
                Need a key?
              </p>
              <Link
                href="/dashboard/api-keys"
                className="inline-flex items-center gap-1.5 text-sm font-medium"
                style={{ color: 'var(--accent)' }}
              >
                Create one in the dashboard
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            </div>
          </nav>

          {/* ---------------------------------------------------- content */}
          <div className="min-w-0 space-y-14">
            {/* Authentication */}
            <Section id="authentication" title="Authentication" icon={KeyRound}>
              <p>
                Every request needs a gateway API key. Create one in your dashboard, then
                send it as a bearer token. Keys look like{' '}
                <code className="font-mono text-[13px]">aether_live_</code> followed by a
                random secret.
              </p>
              <p>
                The key is shown once when you create it. Only a hash of it is stored, so
                a copy of the secret cannot be recovered from the dashboard later. If you
                lose it, revoke it and make another one.
              </p>
              <CodeBlock code={authCurl} language="bash" label="List models" />
              <CodeBlock code={authNode} language="javascript" label="Node" />
              <p>
                The <code className="font-mono text-[13px]">x-api-key</code> header works
                too, for clients that send the key that way.
              </p>
            </Section>

            {/* Base URL */}
            <Section id="base-url" title="Base URL" icon={Terminal}>
              <p>
                Point your client at the gateway instead of a provider. The OpenAI SDKs
                take a base URL, so the change is one line.
              </p>
              <CodeBlock
                code={`OPENAI_BASE_URL="${siteUrl}/api/v1"\nOPENAI_API_KEY="aether_live_your_key_here"`}
                language="bash"
                label="Environment"
              />
              <p>
                Every route below is relative to that base URL. The full path of the
                chat endpoint is{' '}
                <code className="font-mono text-[13px]">{siteUrl}/api/v1/chat/completions</code>.
              </p>
            </Section>

            {/* Chat */}
            <Section id="chat" title="Chat completions" icon={Layers}>
              <p>
                <code className="font-mono text-[13px]">POST /chat/completions</code> takes
                the OpenAI request body. The fields we support are{' '}
                <code className="font-mono text-[13px]">model</code>,{' '}
                <code className="font-mono text-[13px]">messages</code>,{' '}
                <code className="font-mono text-[13px]">temperature</code>,{' '}
                <code className="font-mono text-[13px]">max_tokens</code>,{' '}
                <code className="font-mono text-[13px]">max_completion_tokens</code>,{' '}
                <code className="font-mono text-[13px]">stream</code>, and{' '}
                <code className="font-mono text-[13px]">tools</code>. Unknown fields are
                passed through to the provider.
              </p>
              <CodeBlock code={chatCurl} language="bash" label="Request" />
              <p>The response follows the OpenAI shape:</p>
              <CodeBlock code={chatResponse} language="json" label="Response" />
              <p>
                Three headers tell you what happened behind the scene.{' '}
                <code className="font-mono text-[13px]">x-aether-provider</code> names the
                backend that served the request.{' '}
                <code className="font-mono text-[13px]">x-aether-upstream-model</code> is
                the model on that backend.{' '}
                <code className="font-mono text-[13px]">x-aether-substitute</code> is{' '}
                <code className="font-mono text-[13px]">1</code> when a different model
                answered than the one you asked for.
              </p>
            </Section>

            {/* Models */}
            <Section id="models" title="Models" icon={BookOpen}>
              <p>
                <code className="font-mono text-[13px]">GET /models</code> returns the
                published catalogue. Each entry carries the id you put in the{' '}
                <code className="font-mono text-[13px]">model</code> field, plus the
                context window, the price per million tokens, and the capabilities.
              </p>
              <p>
                The ids are ours, not the provider&apos;s. That is deliberate. A published
                id stays valid when we move the model to a different backend, so your
                code does not break when a provider changes its lineup.
              </p>
              <p>
                The catalogue is pulled from the providers at runtime and deduplicated.
                A model that two backends serve appears once.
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
        "name": "Llama 3 3 70b",
        "provider": "vercel",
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
                label="Response"
              />
              <p>
                <code className="font-mono text-[13px]">GET /providers</code> returns the
                backends that are live, without the keys or the routing order.
              </p>
            </Section>

            {/* Auto routing */}
            <Section id="auto" title="Automatic routing" icon={Gauge}>
              <p>
                Send <code className="font-mono text-[13px]">"auto"</code> as the model and
                the gateway picks one for the request. Images steer it to a vision
                model. A reasoning budget steers it to a reasoning model. Otherwise it
                takes a balanced model.
              </p>
              <p>
                The gateway also fails over on its own. If the first backend answers
                with a rate limit or a server error, the request moves to the next one
                that serves the same model, and then to another model of the same tier.
                Your code sees a normal response. A bad request, a rejected key, or a
                400 comes back straight away, because retrying those cannot work.
              </p>
              <p>
                If a different model ends up serving the request, the{' '}
                <code className="font-mono text-[13px]">x-aether-substitute</code> header
                is set to <code className="font-mono text-[13px]">1</code> so you can see
                it in your logs.
              </p>
            </Section>

            {/* Streaming */}
            <Section id="streaming" title="Streaming" icon={Terminal}>
              <p>
                Set <code className="font-mono text-[13px]">stream: true</code> and the
                response is server-sent events in the OpenAI chunk format. The stream
                ends with <code className="font-mono text-[13px]">data: [DONE]</code>.
              </p>
              <CodeBlock code={streamCurl} language="bash" label="Request" />
              <CodeBlock code={streamOutput} language="text" label="Response" />
              <p>
                A final chunk carries the usage block, so a streamed request is metered
                the same way an unstreamed one is. That chunk also carries an{' '}
                <code className="font-mono text-[13px]">aether</code> object with the
                provider that actually served the request, because a failover can
                change the backend after the response headers have already gone out.
              </p>
            </Section>

            {/* Errors */}
            <Section id="errors" title="Errors" icon={AlertCircle}>
              <p>Errors come back in the OpenAI error shape:</p>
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
                label="Error"
              />
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left">
                      <th className="pb-2 pr-4 font-mono text-[10px] uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                        Status
                      </th>
                      <th className="pb-2 pr-4 font-mono text-[10px] uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                        Type
                      </th>
                      <th className="pb-2 font-mono text-[10px] uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                        Meaning
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {errorsTable.map((row) => (
                      <tr key={row.code} style={{ borderTop: '1px solid var(--border-subtle)' }}>
                        <td className="py-2.5 pr-4 font-mono text-[13px] tabular-nums">{row.code}</td>
                        <td className="py-2.5 pr-4 font-mono text-[13px]" style={{ color: 'var(--text-secondary)' }}>
                          {row.name}
                        </td>
                        <td className="py-2.5" style={{ color: 'var(--text-secondary)' }}>
                          {row.what}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Section>

            {/* Limits */}
            <Section id="limits" title="Limits" icon={Gauge}>
              <p>
                The free plan comes with a million tokens a month, per account,
                resetting on the first of the month in UTC. The allowance is
                checked before the request is sent, so a request that would push
                you over the ceiling is refused with a 402 and the remaining
                balance rather than being sent and billed.
              </p>
              <p>
                Tokens are the only limit. The number of calls is shown in your
                usage as a count, but a plan does not cap it, so a caller who
                sends many small requests is not charged more than one who sends
                a few large ones.
              </p>
              <p>
                Tokens are counted from what the provider reports, not from an
                estimate. The usage page in your dashboard shows the running
                total, a daily breakdown, and every request with the backend
                that served it.
              </p>
              <p>
                There is also a short window rate limit of 120 requests per minute
                per address. It returns a 429 with the number of seconds to wait.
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
  title,
  icon: Icon,
  children,
}: {
  id: string;
  title: string;
  icon: typeof KeyRound;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-24">
      <div className="flex items-center gap-2.5 mb-4">
        <Icon className="w-4 h-4" style={{ color: 'var(--accent)' }} aria-hidden="true" />
        <h2 className="font-display text-xl font-semibold tracking-tight">{title}</h2>
      </div>
      <div
        className="space-y-4 text-[15px] leading-relaxed"
        style={{ color: 'var(--text-secondary)' }}
      >
        {children}
      </div>
    </section>
  );
}
