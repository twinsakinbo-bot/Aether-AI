/**
 * Reports the chat-era language still on the public pages.
 *
 * The product is a gateway. Anything that talks about chats, conversations,
 * personas, agents, memory, voice, or a code sandbox belongs to the product
 * this replaced. The API is called chat completions because that is OpenAI's
 * name for the format, so those are not counted.
 *
 * Run with: node scripts/check-copy.mjs
 */
const site = process.env.SITE_URL || 'https://obasi-ai.vercel.app';

const PAGES = [
  '/',
  '/models',
  '/pricing',
  '/docs',
  '/playground',
  '/about',
  '/contact',
  '/changelog',
  '/login',
  '/settings',
  '/billing',
  '/legal/terms',
  '/legal/privacy',
  '/share/example',
];

/** Language that belongs to the chat product. */
const CHAT_ERA = [
  'saved chat',
  'your chats',
  'chats and settings',
  'conversation',
  'persona',
  'custom agent',
  'memory',
  'voice mode',
  'code sandbox',
  'canvas',
  'attach a file',
  'attachment',
  'share this chat',
  'regenerate',
  'chat history',
  'message you send',
  '1,000 requests',
  'requests every month',
  'requests a month',
];

let total = 0;

for (const path of PAGES) {
  const res = await fetch(`${site}${path}`, { redirect: 'manual' });
  const html = res.status === 200 ? await res.text() : '';

  // The rendered text, without the script tags and the markup.
  const text = html
    .replace(/<script[\s\S]*?<\/script>/g, ' ')
    .replace(/<style[\s\S]*?<\/style>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z#0-9]+;/gi, ' ')
    .replace(/\s+/g, ' ');

  const hits = CHAT_ERA.filter((phrase) =>
    // A word boundary, so "personal information" does not match "persona".
    new RegExp(`\\b${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(text)
  );
  if (hits.length > 0) {
    total += hits.length;
    console.log(`  ${path}`);
    for (const hit of hits) {
      const at = text.toLowerCase().indexOf(hit.toLowerCase());
      console.log(`     "${hit}"  ->  ...${text.slice(Math.max(0, at - 60), at + 90).trim()}...`);
    }
  }
}

console.log(total === 0 ? '\nNo chat-era language on the public pages.' : `\n${total} chat-era phrase(s) found.`);
