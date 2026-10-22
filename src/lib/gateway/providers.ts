import { prisma } from '@/lib/db/prisma';
import { DynamicProvider } from '@/lib/ai/providers/dynamic';
import { AIProvider } from '@/lib/ai/types';

/**
 * Provider registry.
 *
 * Providers live in the `Provider` table so the admin dashboard can add,
 * reprioritise, disable, or remove them without a redeploy. This module is the
 * only place that knows how a database row becomes a runnable client.
 *
 * Two rules shaped this file:
 *
 *  1. A provider row without an API key is not an error. It is a provider the
 *     operator has not finished wiring up, and the router skips it silently
 *     rather than throwing and taking the whole request down.
 *
 *  2. The table is the source of truth, but the environment is the seed. A
 *     fresh database with no rows bootstraps itself from the provider keys
 *     already present in the deployment, so the gateway works on first boot
 *     before anyone opens the admin UI.
 */

export interface ProviderRecord {
  id: string;
  name: string;
  displayName: string;
  type: string;
  apiUrl: string | null;
  model: string;
  apiKey: string | null;
  priority: number;
  isEnabled: boolean;
  isSystem: boolean;
}

const REGISTRY_TTL_MS = 15_000;
let cached: ProviderRecord[] | null = null;
let cachedAt = 0;
let inFlight: Promise<ProviderRecord[]> | null = null;

/** Environment seeds, in the order they should be tried. */
const ENV_SEEDS: Array<{
  name: string;
  displayName: string;
  type: string;
  apiUrl: string;
  model: string;
  envKey: string;
}> = [
  {
    name: 'vercel',
    displayName: 'Vercel AI Gateway',
    type: 'vercel-gateway',
    apiUrl: 'https://ai-gateway.vercel.sh/v1/chat/completions',
    model: process.env.GATEWAY_MODEL || 'inclusionai/ling-3.0-flash-fin',
    envKey: 'AI_GATEWAY_API_KEY',
  },
  {
    name: 'openrouter',
    displayName: 'OpenRouter',
    type: 'openai-compatible',
    apiUrl: 'https://openrouter.ai/api/v1/chat/completions',
    model: process.env.OPENROUTER_MODEL || 'meta-llama/llama-3.3-70b-instruct:free',
    envKey: 'OPENROUTER_API_KEY',
  },
  {
    name: 'groq',
    displayName: 'Groq',
    type: 'openai-compatible',
    apiUrl: 'https://api.groq.com/openai/v1/chat/completions',
    model: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',
    envKey: 'GROQ_API_KEY',
  },
  {
    name: 'cerebras',
    displayName: 'Cerebras Cloud',
    type: 'openai-compatible',
    apiUrl: 'https://api.cerebras.ai/v1/chat/completions',
    model: process.env.CEREBRAS_MODEL || 'llama3.3-70b',
    envKey: 'CEREBRAS_API_KEY',
  },
  {
    name: 'cloudflare',
    displayName: 'Cloudflare Workers AI',
    type: 'openai-compatible',
    apiUrl: 'https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/run',
    model: 'cf/meta/llama-3.3-70b-instruct-sd',
    envKey: 'CLOUDFLARE_API_KEY',
  },
];

/**
 * Builds the `Provider` table from environment variables, but only when the
 * table has no rows at all. Existing rows always win, because the operator may
 * have deliberately disabled or reordered them.
 */
export async function seedProvidersFromEnv(): Promise<void> {
  try {
    const count = await prisma.provider.count();
    if (count > 0) return;

    const rows = ENV_SEEDS.map((seed, index) => ({
      name: seed.name,
      displayName: seed.displayName,
      type: seed.type,
      apiUrl: seed.apiUrl,
      model: seed.model,
      apiKey: process.env[seed.envKey]?.trim() || null,
      priority: index,
      isEnabled: Boolean(process.env[seed.envKey]?.trim()),
      isSystem: true,
    }));

    // Only insert what we have keys for. A provider with no key would be
    // dead weight in the catalogue.
    const usable = rows.filter((r) => r.apiKey);
    if (usable.length === 0) return;

    await prisma.provider.createMany({ data: usable, skipDuplicates: true });
    invalidateProviderCache();
  } catch (err: unknown) {
    // A seeding failure must not stop the app from booting. The operator can
    // add providers by hand from the admin dashboard.
    console.warn('[Gateway] Could not seed providers from env:', (err as Error).message);
  }
}

/** Drops the in-process cache so the next read hits the database. */
export function invalidateProviderCache(): void {
  cached = null;
  cachedAt = 0;
}

/** All provider rows, enabled or not, ordered by priority. */
export async function listProviders(): Promise<ProviderRecord[]> {
  return prisma.provider.findMany({
    orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
    select: {
      id: true,
      name: true,
      displayName: true,
      type: true,
      apiUrl: true,
      model: true,
      apiKey: true,
      priority: true,
      isEnabled: true,
      isSystem: true,
    },
  });
}

/** Enabled provider rows, cached briefly so hot paths do not hammer the DB. */
export async function getEnabledProviders(): Promise<ProviderRecord[]> {
  const now = Date.now();
  if (cached && now - cachedAt < REGISTRY_TTL_MS) return cached;
  if (inFlight) return inFlight;

  inFlight = (async () => {
    try {
      // A fresh database has no providers. Seed it from the environment so
      // the gateway works on first boot, before anyone opens the admin UI.
      const count = await prisma.provider.count();
      if (count === 0) {
        await seedProvidersFromEnv();
      }

      const rows = await prisma.provider.findMany({
        where: { isEnabled: true },
        orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
        select: {
          id: true,
          name: true,
          displayName: true,
          type: true,
          apiUrl: true,
          model: true,
          apiKey: true,
          priority: true,
          isEnabled: true,
          isSystem: true,
        },
      });
      cached = rows;
      cachedAt = Date.now();
      return rows;
    } catch (err: unknown) {
      console.warn('[Gateway] Could not load providers from database:', (err as Error).message);
      // Fall back to the env seeds so a database outage does not take the
      // gateway down entirely.
      return ENV_SEEDS.map((seed, index) => ({
        id: `env-${seed.name}`,
        name: seed.name,
        displayName: seed.displayName,
        type: seed.type,
        apiUrl: seed.apiUrl,
        model: seed.model,
        apiKey: process.env[seed.envKey]?.trim() || null,
        priority: index,
        isEnabled: Boolean(process.env[seed.envKey]?.trim()),
        isSystem: true,
      })).filter((p) => p.apiKey);
    } finally {
      inFlight = null;
    }
  })();

  return inFlight;
}

/**
 * Turns a provider row into a runnable client. Returns null when the row has
 * no API key, because an unauthenticated provider can only ever fail.
 */
export function buildProviderClient(row: ProviderRecord): AIProvider | null {
  if (!row.apiKey || !row.apiKey.trim()) return null;

  return new DynamicProvider({
    name: row.name,
    model: row.model,
    apiUrl: row.apiUrl || undefined,
    apiKey: row.apiKey,
    type: row.type,
  });
}

/** Enabled providers that are actually runnable, as clients. */
export async function getProviderClients(): Promise<Array<{ row: ProviderRecord; client: AIProvider }>> {
  const rows = await getEnabledProviders();
  const out: Array<{ row: ProviderRecord; client: AIProvider }> = [];
  for (const row of rows) {
    const client = buildProviderClient(row);
    if (client) out.push({ row, client });
  }
  return out;
}

/** A provider row by its slug, including disabled ones. */
export async function getProviderByName(name: string): Promise<ProviderRecord | null> {
  return prisma.provider.findUnique({
    where: { name },
    select: {
      id: true,
      name: true,
      displayName: true,
      type: true,
      apiUrl: true,
      model: true,
      apiKey: true,
      priority: true,
      isEnabled: true,
      isSystem: true,
    },
  });
}
