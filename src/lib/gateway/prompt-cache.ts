import { createHash } from 'crypto';
import { Message, AIResponse } from '@/lib/ai/types';

interface CachedEntry {
  response: AIResponse;
  provider: string;
  model: string;
  createdAt: number;
  expiresAt: number;
  hits: number;
  bytes: number;
}

const CACHE_MAX_ENTRIES = 1000;
const CACHE_MAX_BYTES = 20 * 1024 * 1024; // 20 MiB cap
const CACHE_MAX_ENTRY_BYTES = 2 * 1024 * 1024; // Do not cache >2 MiB individual payloads
const DEFAULT_TTL_MS = 1000 * 60 * 60; // 1 hour

const memoryCache = new Map<string, CachedEntry>();
let totalCachedBytes = 0;

let cacheStats = {
  hits: 0,
  misses: 0,
  tokensSaved: 0,
};

function estimateEntryBytes(data: { response: AIResponse; provider: string; model: string }): number {
  try {
    return Buffer.byteLength(JSON.stringify(data), 'utf8');
  } catch {
    return (data.response.content?.length || 0) * 2 + 512;
  }
}

function sweepExpired(now: number): void {
  for (const [key, entry] of memoryCache.entries()) {
    if (now > entry.expiresAt) {
      memoryCache.delete(key);
      totalCachedBytes = Math.max(0, totalCachedBytes - entry.bytes);
    }
  }
}

/**
 * Builds a deterministic fingerprint for a completion request.
 */
export function buildPromptFingerprint(
  modelSlug: string,
  messages: Message[],
  options?: {
    userId?: string;
    temperature?: number;
    topP?: number;
    maxTokens?: number;
    stop?: string | string[];
    tools?: unknown[];
    toolChoice?: unknown;
    responseFormat?: unknown;
    reasoningEffort?: string;
    parallelToolCalls?: boolean;
    systemPrompt?: string;
    images?: string[];
  }
): string {
  // Normalize messages: roles, trimmed contents, tool metadata
  const normalized = messages.map((m) => ({
    r: m.role,
    c: (m.content || '').trim(),
    name: m.name || '',
    tcid: m.tool_call_id || '',
    tc: m.tool_calls || [],
  }));

  const imageHashes =
    options?.images && options.images.length > 0
      ? options.images.map((img) => createHash('sha256').update(img).digest('hex'))
      : [];

  const payload = {
    u: options?.userId || '',
    m: modelSlug.toLowerCase().trim(),
    msgs: normalized,
    sys: options?.systemPrompt?.trim() || '',
    t:
      typeof options?.temperature === 'number' && Number.isFinite(options.temperature)
        ? Math.round(options.temperature * 100) / 100
        : null,
    tp:
      typeof options?.topP === 'number' && Number.isFinite(options.topP)
        ? Math.round(options.topP * 100) / 100
        : null,
    max: options?.maxTokens || 0,
    stop: options?.stop ?? null,
    tools: options?.tools ? JSON.stringify(options.tools) : '',
    tc: options?.toolChoice !== undefined ? JSON.stringify(options.toolChoice) : '',
    rf: options?.responseFormat ? JSON.stringify(options.responseFormat) : '',
    re: options?.reasoningEffort || '',
    ptc: options?.parallelToolCalls ?? null,
    imgs: imageHashes,
  };

  return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

/**
 * Checks whether a request should qualify for semantic caching.
 * Deterministic requests (temperature <= 0.4) or explicit cache requests qualify,
 * except multimodal image requests which bypass the text cache.
 */
export function isCacheableRequest(options?: {
  temperature?: number;
  cache?: boolean;
  hasImages?: boolean;
}): boolean {
  if (options?.hasImages) return false;
  if (options?.cache === false) return false;
  if (options?.cache === true) return true;
  const temp = options?.temperature ?? 0.7;
  // Deterministic or low-randomness queries are safe to cache
  return temp <= 0.4;
}

/**
 * Retrieves a cached AI response if present and unexpired.
 */
export function getCachedPromptResponse(fingerprint: string): {
  response: AIResponse;
  provider: string;
  model: string;
} | null {
  const entry = memoryCache.get(fingerprint);
  if (!entry) {
    cacheStats.misses += 1;
    return null;
  }

  if (Date.now() > entry.expiresAt) {
    memoryCache.delete(fingerprint);
    totalCachedBytes = Math.max(0, totalCachedBytes - entry.bytes);
    cacheStats.misses += 1;
    return null;
  }

  // Refresh insertion order for true LRU eviction
  memoryCache.delete(fingerprint);
  memoryCache.set(fingerprint, entry);

  entry.hits += 1;
  cacheStats.hits += 1;
  const tokens = entry.response.usage?.totalTokens ?? 0;
  cacheStats.tokensSaved += tokens;

  return {
    response: entry.response,
    provider: entry.provider,
    model: entry.model,
  };
}

/**
 * Stores an AI response in the gateway cache.
 */
export function storeCachedPromptResponse(
  fingerprint: string,
  data: {
    response: AIResponse;
    provider: string;
    model: string;
  },
  ttlMs = DEFAULT_TTL_MS
): void {
  const bytes = estimateEntryBytes(data);
  if (bytes > CACHE_MAX_ENTRY_BYTES) return;

  const now = Date.now();
  const existing = memoryCache.get(fingerprint);
  if (existing) {
    memoryCache.delete(fingerprint);
    totalCachedBytes = Math.max(0, totalCachedBytes - existing.bytes);
  }

  if (memoryCache.size >= CACHE_MAX_ENTRIES || totalCachedBytes + bytes > CACHE_MAX_BYTES) {
    sweepExpired(now);
  }

  // Evict least-recently-used entries until within both entry and byte caps
  while (
    memoryCache.size > 0 &&
    (memoryCache.size >= CACHE_MAX_ENTRIES || totalCachedBytes + bytes > CACHE_MAX_BYTES)
  ) {
    const oldestKey = memoryCache.keys().next().value;
    if (!oldestKey) break;
    const evicted = memoryCache.get(oldestKey);
    memoryCache.delete(oldestKey);
    if (evicted) {
      totalCachedBytes = Math.max(0, totalCachedBytes - evicted.bytes);
    }
  }

  memoryCache.set(fingerprint, {
    response: data.response,
    provider: data.provider,
    model: data.model,
    createdAt: now,
    expiresAt: now + ttlMs,
    hits: 0,
    bytes,
  });
  totalCachedBytes += bytes;
}

/**
 * Clears the prompt cache (useful in tests or admin actions).
 */
export function clearPromptCache(): void {
  memoryCache.clear();
  totalCachedBytes = 0;
  cacheStats = { hits: 0, misses: 0, tokensSaved: 0 };
}

/**
 * Returns current prompt cache telemetry.
 */
export function getPromptCacheStats() {
  return {
    entries: memoryCache.size,
    hits: cacheStats.hits,
    misses: cacheStats.misses,
    tokensSaved: cacheStats.tokensSaved,
    hitRate:
      cacheStats.hits + cacheStats.misses > 0
        ? Math.round((cacheStats.hits / (cacheStats.hits + cacheStats.misses)) * 100)
        : 0,
  };
}
