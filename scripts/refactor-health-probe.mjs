/**
 * Refactor the health probe so it reuses the provider rows it already has.
 *
 * The probe used to read each provider from the database again, one query per
 * provider, even though the caller had just loaded every enabled provider
 * with the same columns. That put a database round trip in front of every
 * health check.
 *
 * The probe now takes the provider record as an argument. The database read
 * stays for the callers that probe a single provider by name, so both paths
 * work.
 *
 * Run with: node scripts/refactor-health-probe.mjs
 */
import fs from 'fs';
import path from 'path';

const target = path.join('src', 'lib', 'gateway', 'health-probe.ts');
let src = fs.readFileSync(target, 'utf8');
const original = src;

// The file uses Windows line endings, so every multi-line needle is written
// with a newline-tolerant helper. A literal string needs the real carriage
// return, so the source text is split on newlines and rejoined.
const EOL = src.includes('\r\n') ? '\r\n' : '\n';
const nl = (s) => s.split('\n').join(EOL);

// 1. The signature and the database read become optional.
const oldSignature = nl(`async function probeProvider(name: string): Promise<ProviderHealthReport> {
  const cached = probeCache.get(name);
  if (cached && Date.now() - new Date(cached.checkedAt).getTime() < PROBE_TTL_MS) {
    return cached;
  }

  const provider = await prisma.provider.findUnique({
    where: { name },
    select: {
      id: true,
      name: true,
      displayName: true,
      apiUrl: true,
      model: true,
      apiKey: true,
      isEnabled: true,
    },
  });

  if (!provider || !provider.isEnabled) {`);

const newSignature = nl(`/**
 * The columns a probe needs from a provider row.
 *
 * This is the shape \`getEnabledProviders\` already returns, so the probe can
 * take a row it was handed instead of reading the database again.
 */
type ProbeProviderRow = {
  id: string;
  name: string;
  displayName: string;
  apiUrl: string;
  model: string;
  apiKey: string | null;
  isEnabled: boolean;
};

async function probeProvider(
  name: string,
  known?: ProbeProviderRow
): Promise<ProviderHealthReport> {
  const cached = probeCache.get(name);
  if (cached && Date.now() - new Date(cached.checkedAt).getTime() < PROBE_TTL_MS) {
    return cached;
  }

  // The caller often has the row already. Reading it again would put a
  // database round trip in front of every probe.
  const provider =
    known ??
    (await prisma.provider.findUnique({
      where: { name },
      select: {
        id: true,
        name: true,
        displayName: true,
        apiUrl: true,
        model: true,
        apiKey: true,
        isEnabled: true,
      },
    }));

  if (!provider || !provider.isEnabled) {`);

if (!src.includes(oldSignature)) {
  console.error('signature block not found');
  process.exit(1);
}
src = src.replace(oldSignature, newSignature);

// 2. The global probe passes the rows it already has.
const oldGlobal = nl(`export async function runGlobalHealthProbe(): Promise<ProviderHealthReport[]> {
  const providers = await getEnabledProviders();
  const reports = await Promise.all(providers.map((p) => probeProvider(p.name)));
  lastGlobalProbeAt = Date.now();
  return reports;
}`);

const newGlobal = nl(`export async function runGlobalHealthProbe(): Promise<ProviderHealthReport[]> {
  const providers = await getEnabledProviders();
  // The rows are handed straight to the probe, so the probe does not read
  // them from the database one at a time.
  const reports = await Promise.all(providers.map((p) => probeProvider(p.name, p)));
  lastGlobalProbeAt = Date.now();
  return reports;
}`);

if (!src.includes(oldGlobal)) {
  console.error('global probe block not found');
  process.exit(1);
}
src = src.replace(oldGlobal, newGlobal);

if (src === original) {
  console.error('nothing changed');
  process.exit(1);
}

fs.writeFileSync(target, src, 'utf8');
console.log('refactored health-probe.ts');
