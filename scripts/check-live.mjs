/**
 * Checks the live deployment.
 *
 * Run with: node scripts/check-live.mjs
 */
const site = process.env.SITE_URL || 'https://obasi-ai.vercel.app';

const PAGES = [
  '/',
  '/models',
  '/pricing',
  '/docs',
  '/dashboard',
  '/dashboard/api-keys',
  '/dashboard/usage',
  '/login',
  '/playground',
  '/admin',
  '/about',
  '/contact',
  '/changelog',
  '/legal/terms',
  '/legal/privacy',
  '/sitemap.xml',
  '/robots.txt',
];

const API = [
  ['/api/v1/models', 200],
  ['/api/me', 401],
  ['/api/keys', 401],
  ['/api/usage', 401],
  ['/api/admin/providers', 403],
  ['/api/v1/chat/completions', 401],
];

const GONE = ['/debug-mint', '/api/debug-auth', '/api/v1/providers', '/api/chat', '/api/diagnostics'];

console.log(`site: ${site}\n`);

console.log('pages:');
for (const path of PAGES) {
  try {
    const res = await fetch(`${site}${path}`, { redirect: 'manual' });
    console.log(`  ${path.padEnd(24)} ${res.status}`);
  } catch (err) {
    console.log(`  ${path.padEnd(24)} ERROR ${err.message}`);
  }
}

console.log('\napi:');
for (const [path, expected] of API) {
  try {
    const res = await fetch(`${site}${path}`, { method: path.includes('chat') ? 'POST' : 'GET', redirect: 'manual' });
    const mark = res.status === expected ? 'ok' : 'UNEXPECTED';
    console.log(`  ${path.padEnd(28)} ${res.status} (expected ${expected}) ${mark}`);
  } catch (err) {
    console.log(`  ${path.padEnd(28)} ERROR ${err.message}`);
  }
}

console.log('\nremoved routes:');
for (const path of GONE) {
  try {
    const res = await fetch(`${site}${path}`, { redirect: 'manual' });
    const mark = res.status === 404 ? 'ok' : 'STILL THERE';
    console.log(`  ${path.padEnd(24)} ${res.status} ${mark}`);
  } catch (err) {
    console.log(`  ${path.padEnd(24)} ERROR ${err.message}`);
  }
}

console.log('\ncatalogue:');
const models = await (await fetch(`${site}/api/v1/models`)).json();
const free = models.data.filter((m) => m.aether?.free);
console.log(`  ${models.data.length} models, ${free.length} free`);
const byTier = {};
for (const m of models.data) byTier[m.aether?.tier] = (byTier[m.aether?.tier] || 0) + 1;
console.log(`  tiers: ${JSON.stringify(byTier)}`);

const raw = JSON.stringify(models);
const leaks = ['vercel', 'openrouter', 'groq', 'cerebras'].filter(
  (name) => raw.toLowerCase().includes(name)
);
console.log(`  backends named in the payload: ${leaks.length ? leaks.join(', ') : 'none'}`);
