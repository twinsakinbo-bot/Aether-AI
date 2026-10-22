/**
 * Checks the deduplication against the live provider catalogues.
 *
 * Run with: node scripts/check-dedupe.mjs
 * It prints how many raw models each provider returns, how many survive
 * deduplication, and which models collapsed onto more than one id.
 */
import 'dotenv/config';

const VENDOR_SUFFIXES = [
  '-instruct',
  '-versatile',
  '-chat',
  '-it',
  '-preview',
  '-latest',
  '-exp',
  '-high',
  '-low',
  '-thinking',
];

function canonicalSignature(rawId) {
  let id = (rawId || '').toLowerCase().trim();
  if (!id) return '';
  id = id.replace(/^[^/]+\//, '');
  id = id.replace(/:(free|paid|nitro|online|beta|extended|thinking)$/i, '');
  id = id.replace(/[-_.]?\d{4}[-_]\d{2}[-_]\d{2}$/, '');
  id = id.replace(/[-_.]?\d{8}$/, '');
  id = id.replace(/\.(\d+)/g, '-$1');
  for (const suffix of VENDOR_SUFFIXES) {
    if (id.endsWith(suffix)) {
      id = id.slice(0, -suffix.length);
      break;
    }
  }
  return id.replace(/[-_]+/g, '-').replace(/^-|-$/g, '');
}

async function fetchModels(name, url, key) {
  if (!key) return { name, models: [] };
  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      console.log(`  ${name}: http ${res.status}`);
      return { name, models: [] };
    }
    const json = await res.json();
    return { name, models: json.data || json.models || [] };
  } catch (err) {
    console.log(`  ${name}: ${err.message}`);
    return { name, models: [] };
  }
}

const sources = await Promise.all([
  fetchModels('vercel', 'https://ai-gateway.vercel.sh/v1/models', process.env.AI_GATEWAY_API_KEY),
  fetchModels('openrouter', 'https://openrouter.ai/api/v1/models', process.env.OPENROUTER_API_KEY),
]);

const total = sources.reduce((sum, s) => sum + s.models.length, 0);
console.log(`\nRaw models: ${total}`);
for (const s of sources) console.log(`  ${s.name}: ${s.models.length}`);

const bySignature = new Map();
for (const s of sources) {
  for (const m of s.models) {
    const sig = canonicalSignature(m.id);
    if (!sig) continue;
    if (!bySignature.has(sig)) bySignature.set(sig, []);
    bySignature.get(sig).push({ id: m.id, provider: s.name });
  }
}

const collapsed = [...bySignature.entries()].filter(([, v]) => v.length > 1);
console.log(`\nUnique after dedupe: ${bySignature.size}`);
console.log(`Collapsed groups: ${collapsed.length}`);
console.log(`Models removed as duplicates: ${total - bySignature.size}`);

console.log('\nSample collapsed groups:');
for (const [sig, entries] of collapsed.slice(0, 12)) {
  console.log(`  ${sig}`);
  for (const e of entries) console.log(`      ${e.provider.padEnd(11)} ${e.id}`);
}
