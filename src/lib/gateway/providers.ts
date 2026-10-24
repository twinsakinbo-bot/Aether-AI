import crypto from 'crypto';
import { prisma } from '@/lib/db/prisma';
import { DynamicProvider } from '@/lib/ai/providers/dynamic';
import { AIProvider } from '@/lib/ai/types';

const ENC_PREFIX = 'enc:v1:';
const DEFAULT_ENCRYPTION_SECRET = 'aether-gateway-provider-secret-v1';

function deriveEncryptionKey(): Buffer {
  const secret = process.env.PROVIDER_ENCRYPTION_KEY || DEFAULT_ENCRYPTION_SECRET;
  return crypto.createHash('sha256').update(secret).digest();
}

function deriveCandidateEncryptionKeys(): Buffer[] {
  const secrets = [
    process.env.PROVIDER_ENCRYPTION_KEY,
    DEFAULT_ENCRYPTION_SECRET,
    process.env.NEXTAUTH_SECRET,
    process.env.AUTH_SECRET,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    process.env.JWT_SECRET,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  ].filter((s): s is string => Boolean(s && s.trim()));

  const unique = [...new Set(secrets)];
  return unique.map((secret) => crypto.createHash('sha256').update(secret).digest());
}

/**
 * Encrypts a provider API key at rest using AES-256-GCM.
 * Already-encrypted values (`enc:v1:...`) are returned unchanged.
 */
export function encryptProviderKey(plaintext: string | null | undefined): string | null {
  const trimmed = (plaintext || '').trim();
  if (!trimmed) return null;
  if (trimmed.startsWith(ENC_PREFIX)) return trimmed;

  try {
    const key = deriveEncryptionKey();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(trimmed, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${ENC_PREFIX}${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
  } catch {
    return trimmed;
  }
}

/**
 * Transparently decrypts a stored provider API key.
 * Plaintext keys stored before encryption was enabled are returned as-is.
 * Tries all candidate environment secrets so keys encrypted locally or on
 * serverless deployments always decrypt cleanly across environments.
 */
export function decryptProviderKey(stored: string | null | undefined): string | null {
  const trimmed = (stored || '').trim();
  if (!trimmed) return null;
  if (!trimmed.startsWith(ENC_PREFIX)) return trimmed;

  const payload = trimmed.slice(ENC_PREFIX.length);
  const [ivB64, tagB64, cipherB64] = payload.split(':');
  if (!ivB64 || !tagB64 || !cipherB64) return null;

  const iv = Buffer.from(ivB64, 'base64');
  const tag = Buffer.from(tagB64, 'base64');
  const cipherBuf = Buffer.from(cipherB64, 'base64');

  for (const key of deriveCandidateEncryptionKeys()) {
    try {
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
      decipher.setAuthTag(tag);
      const decrypted = Buffer.concat([decipher.update(cipherBuf), decipher.final()]);
      const plain = decrypted.toString('utf8').trim();
      if (plain) return plain;
    } catch {
      // Try next candidate secret
    }
  }

  return null;
}

/**
 * Cleans and validates an API key string before saving.
 * Strips surrounding quotes/Bearer prefix and rejects multiline or whitespace-containing pastes.
 */
export function sanitizeProviderApiKey(raw: string | null | undefined): {
  valid: boolean;
  key: string | null;
  error?: string;
} {
  if (raw === null || raw === undefined) return { valid: true, key: null };
  let cleaned = String(raw).trim();
  if (!cleaned) return { valid: true, key: null };

  // Strip accidental "Bearer " prefix or wrapping quotes
  cleaned = cleaned.replace(/^Bearer\s+/i, '').replace(/^["']+|["']+$/g, '').trim();

  if (/[\r\n\s]/.test(cleaned)) {
    return {
      valid: false,
      key: null,
      error: 'The API key cannot contain spaces or multiple lines.',
    };
  }

  return { valid: true, key: cleaned };
}

function withDecryptedKey<T extends { apiKey: string | null }>(row: T): T {
  return { ...row, apiKey: decryptProviderKey(row.apiKey) };
}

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

/**
 * The base URL of a provider.
 *
 * A provider's documentation shows a base URL, ending at the version. A full
 * chat endpoint is reduced to its base so both forms end up stored the same
 * way, and the endpoints are built from the base when they are needed.
 */
export function baseUrlOf(apiUrl: string | null | undefined): string | null {
  const url = (apiUrl || '').trim().replace(/\/+$/, '');
  if (!url) return null;
  if (/\/chat\/completions$/.test(url)) {
    return url.replace(/\/chat\/completions$/, '');
  }
  return url;
}

export function isKeylessProvider(nameOrUrl: string | null | undefined): boolean {
  if (!nameOrUrl) return false;
  const s = nameOrUrl.toLowerCase();
  return (
    s.includes('pollinations') ||
    s.includes('localhost') ||
    s.includes('127.0.0.1') ||
    s.includes('ollama')
  );
}

/**
 * The chat completions endpoint for a provider.
 *
 * The admin form asks for a base URL, because that is what a provider's
 * documentation shows. A base URL ends at the version, so the endpoint is
 * built from it. A full endpoint is left alone, so a provider whose endpoint
 * is not the conventional one still works.
 */
export function chatCompletionsUrl(apiUrl: string | null | undefined): string | null {
  let url = (apiUrl || '').trim().replace(/\/+$/, '');
  if (!url) return null;
  if (url.includes('gen.pollinations.ai')) {
    url = url.replace(/\/vi\b/i, '/v1');
    if (!url.includes('/v1')) url = `${url}/v1`;
    if (url.endsWith('/v1')) return `${url}/chat/completions`;
    if (/\/chat\/completions$/.test(url)) return url;
    return `${url}/chat/completions`;
  }
  if (url.includes('text.pollinations.ai') || url.includes('pollinations.ai')) {
    return 'https://text.pollinations.ai/openai/chat/completions';
  }
  if (url.includes('huggingface.co')) {
    if (url.includes('api-inference.huggingface.co')) {
      url = url.replace('api-inference.huggingface.co', 'router.huggingface.co');
    }
    if (!url.includes('/v1')) url = `${url}/v1`;
    if (url.endsWith('/v1')) return `${url}/chat/completions`;
  }
  if (/\/chat\/completions$/.test(url)) return url;
  if (url.includes('generativelanguage.googleapis.com')) {
    if (url.endsWith('/openai')) return `${url}/chat/completions`;
    if (!url.includes('/openai')) return `${url}/openai/chat/completions`;
  }
  return `${url}/chat/completions`;
}

/**
 * The models endpoint for a provider.
 *
 * Derived from the same base URL. A provider that does not publish a model
 * list returns null, and the catalogue simply has nothing from it.
 */
export function modelsUrl(apiUrl: string | null | undefined): string | null {
  let url = (apiUrl || '').trim().replace(/\/+$/, '');
  if (!url) return null;
  if (url.includes('gen.pollinations.ai')) {
    url = url.replace(/\/vi\b/i, '/v1');
    if (!url.includes('/v1')) url = `${url}/v1`;
    if (url.endsWith('/v1')) return `${url}/models`;
    if (/\/models$/.test(url)) return url;
    return `${url}/models`;
  }
  if (url.includes('text.pollinations.ai') || url.includes('pollinations.ai')) {
    return 'https://text.pollinations.ai/openai/models';
  }
  if (url.includes('huggingface.co')) {
    if (url.includes('api-inference.huggingface.co')) {
      url = url.replace('api-inference.huggingface.co', 'router.huggingface.co');
    }
    if (!url.includes('/v1')) url = `${url}/v1`;
    if (url.endsWith('/v1')) return `${url}/models`;
  }
  if (url.includes('generativelanguage.googleapis.com')) {
    if (url.endsWith('/openai')) return `${url}/models`;
    if (!url.includes('/openai')) return `${url}/openai/models`;
  }
  if (/\/models$/.test(url)) return url;
  if (/\/chat\/completions$/.test(url)) {
    return url.replace(/\/chat\/completions$/, '/models');
  }
  return `${url}/models`;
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
  {
    name: 'google',
    displayName: 'Google',
    type: 'openai-compatible',
    apiUrl: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    model: 'gemini-3.5-flash',
    envKey: 'GEMINI_API_KEY',
  },
  {
    name: 'sambanova',
    displayName: 'SambaNova Cloud',
    type: 'openai-compatible',
    apiUrl: 'https://api.sambanova.ai/v1/chat/completions',
    model: 'Meta-Llama-3.3-70B-Instruct',
    envKey: 'SAMBANOVA_API_KEY',
  },
  {
    name: 'github',
    displayName: 'GitHub Models',
    type: 'openai-compatible',
    apiUrl: 'https://models.inference.ai.azure.com/chat/completions',
    model: 'gpt-4o-mini',
    envKey: 'GITHUB_TOKEN',
  },
  {
    name: 'mistral',
    displayName: 'Mistral AI',
    type: 'openai-compatible',
    apiUrl: 'https://api.mistral.ai/v1/chat/completions',
    model: 'mistral-small-latest',
    envKey: 'MISTRAL_API_KEY',
  },
  {
    name: 'cohere',
    displayName: 'Cohere',
    type: 'openai-compatible',
    apiUrl: 'https://api.cohere.com/v2/chat',
    model: 'command-r',
    envKey: 'COHERE_API_KEY',
  },
  {
    name: 'huggingface',
    displayName: 'Hugging Face',
    type: 'openai-compatible',
    apiUrl: 'https://router.huggingface.co/v1/chat/completions',
    model: 'meta-llama/Llama-3.1-8B-Instruct',
    envKey: 'HUGGINGFACE_API_KEY',
  },
  {
    name: 'pollinations',
    displayName: 'Pollinations AI',
    type: 'openai-compatible',
    apiUrl: 'https://gen.pollinations.ai/v1/chat/completions',
    model: 'openai/gpt-5.4-nano',
    envKey: 'POLLINATIONS_API_KEY',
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

let cachedAll: ProviderRecord[] | null = null;
let cachedAllAt = 0;

/** Drops the in-process cache so the next read hits the database. */
export function invalidateProviderCache(): void {
  cached = null;
  cachedAt = 0;
  cachedAll = null;
  cachedAllAt = 0;
}

/** Forces a fresh read from the database, bypassing the in-process cache. */
export async function refreshProviders(): Promise<ProviderRecord[]> {
  invalidateProviderCache();
  return listProviders();
}

/** All provider rows, enabled or not, ordered by priority. */
export async function listProviders(): Promise<ProviderRecord[]> {
  if (!process.env.VITEST && cachedAll && Date.now() - cachedAllAt < 30_000) {
    return cachedAll;
  }
  const rows = await prisma.provider.findMany({
    orderBy: [{ priority: 'asc' }, { isSystem: 'asc' }, { createdAt: 'asc' }],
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
  const decrypted = rows.map(withDecryptedKey);
  if (!process.env.VITEST) {
    cachedAll = decrypted;
    cachedAllAt = Date.now();
  }
  return decrypted;
}

/** Enabled provider rows, cached briefly so hot paths do not hammer the DB. */
export async function getEnabledProviders(): Promise<ProviderRecord[]> {
  const now = Date.now();
  if (cached && now - cachedAt < REGISTRY_TTL_MS) return cached;
  if (inFlight) return inFlight;

  inFlight = (async () => {
    try {
      const count = await prisma.provider.count();

      // If the database already has providers, read from it exclusively.
      // Do NOT seed from environment variables, because those are meant only
      // for the initial bootstrapping when the table is empty.
      if (count > 0) {
        const rows = (
          await prisma.provider.findMany({
            where: { isEnabled: true },
            orderBy: [{ priority: 'asc' }, { isSystem: 'asc' }, { createdAt: 'asc' }],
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
          })
        ).map(withDecryptedKey);
        cached = rows;
        cachedAt = Date.now();
        return rows;
      }

      // Database is empty – seed from environment so the gateway works on first boot.
      await seedProvidersFromEnv();

      const rows = (
        await prisma.provider.findMany({
          where: { isEnabled: true },
          orderBy: [{ priority: 'asc' }, { isSystem: 'asc' }, { createdAt: 'asc' }],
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
        })
      ).map(withDecryptedKey);
      cached = rows;
      cachedAt = Date.now();
      return rows;
    } catch (err: unknown) {
      console.warn('[Gateway] Could not load providers from database:', (err as Error).message);
      // As a last resort, fall back to environment seeds so the gateway
      // does not completely die when the database is temporarily unavailable.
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
  const isKeyless = isKeylessProvider(row.name) || isKeylessProvider(row.apiUrl);
  const plainKey = decryptProviderKey(row.apiKey);
  if (!plainKey?.trim() && !isKeyless) return null;

  return new DynamicProvider({
    name: row.name,
    model: row.model,
    // The operator may have given a base URL, so the endpoint is built from it
    // here rather than at save time. A row that was written before this
    // existed works too.
    apiUrl: chatCompletionsUrl(row.apiUrl) || undefined,
    apiKey: plainKey || 'keyless',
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
  if (cached && Date.now() - cachedAt < REGISTRY_TTL_MS) {
    const found = cached.find((p) => p.name === name);
    if (found) return found;
  }

  const row = await prisma.provider.findUnique({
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
  return row ? withDecryptedKey(row) : null;
}
