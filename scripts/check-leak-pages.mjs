/**
 * Reports the backends named on the public pages.
 *
 * The gateway's suppliers are the operator's business. A page that names one
 * tells a competitor where to buy, and a visitor who knows the supplier can
 * route around the gateway entirely. The model id is the contract, and it is
 * enough.
 *
 * The model's own vendor is public knowledge and is not counted. Llama is
 * Meta's whoever serves it.
 *
 * Run with: node scripts/check-leak-pages.mjs
 */
const site = process.env.SITE_URL || 'https://obasi-ai.vercel.app';

const PAGES = [
  '/',
  '/models',
  '/pricing',
  '/docs',
  '/playground',
  '/about',
  '/changelog',
  '/login',
  '/sitemap.xml',
];

/** The gateway's backends. */
const BACKENDS = [
  'Vercel AI Gateway',
  'OpenRouter',
  'Groq',
  'Cerebras',
  'Cloudflare Workers',
  'ai-gateway.vercel.sh',
  'openrouter.ai',
  'api.groq.com',
  'api.cerebras.ai',
  'api.cloudflare.com',
];

/** The vendors of models, which are public and are not a leak. */
const VENDORS = [
  'OpenAI',
  'Anthropic',
  'Google',
  'Meta',
  'Mistral',
  'DeepSeek',
  'Qwen',
  'Cohere',
  'xAI',
  'NVIDIA',
  'Alibaba',
  'Z.ai',
  'Moonshot',
  'MiniMax',
  'IBM',
];

let leaks = 0;

for (const path of PAGES) {
  const res = await fetch(`${site}${path}`, { redirect: 'manual' });
  if (res.status !== 200) continue;

  const html = await res.text();
  const text = html
    .replace(/<script[\s\S]*?<\/script>/g, ' ')
    .replace(/<style[\s\S]*?<\/style>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z#0-9]+;/gi, ' ')
    .replace(/\s+/g, ' ');

  const found = BACKENDS.filter((backend) =>
    text.toLowerCase().includes(backend.toLowerCase())
  );

  if (found.length > 0) {
    leaks += found.length;
    console.log(`  ${path}`);
    for (const backend of found) {
      const at = text.toLowerCase().indexOf(backend.toLowerCase());
      console.log(
        `     "${backend}" -> ...${text.slice(Math.max(0, at - 70), at + 80).trim()}...`
      );
    }
  }
}

console.log(
  leaks === 0
    ? '\nNo backend is named on the public pages.'
    : `\n${leaks} backend mention(s) found.`
);
