import { createHash } from 'crypto';
import { Message, AIResponse } from '@/lib/ai/types';

interface CachedEntry {
  response: AIResponse;
  provider: string;
  model: string;
  createdAt: number;
  expiresAt: number;
  hits: number;
}

const CACHE_MAX_ENTRIES = 1000;
const DEFAULT_TTL_MS = 1000 * 60 * 60; // 1 hour

const memoryCache = new Map<string, CachedEntry>();

let cacheStats = {
  hits: 0,
  misses: 0,
  tokensSaved: 0,
};

/**
 * Builds a deterministic fingerprint for a completion request.
 */
export function buildPromptFingerprint(
  modelSlug: string,
  messages: Message[],
  options?: {
    temperature?: number;
    maxTokens?: number;
    tools?: unknown[];
    responseFormat?: unknown;
  }
): string {
  // Normalize messages: roles, trimmed contents, tool names
  const normalized = messages.map((m) => ({
    r: m.role,
    c: (m.content || '').trim(),
    name: m.name || '',
    tc: m.tool_calls || [],
  }));

  const payload = {
    m: modelSlug.toLowerCase().trim(),
    msgs: normalized,
    t: options?.temperature !== undefined ? Math.round(options.temperature * 100) / 100 : 0.7,
    max: options?.maxTokens || 0,
    tools: options?.tools ? JSON.stringify(options.tools) : '',
    rf: options?.responseFormat ? JSON.stringify(options.responseFormat) : '',
  };

  return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

/**
 * Checks whether a request should qualify for semantic caching.
 * Deterministic requests (temperature <= 0.4 or temperature undefined) or explicit cache requests qualify.
 */
export function isCacheableRequest(options?: {
  temperature?: number;
  cache?: boolean;
}): boolean {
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
    cacheStats.misses += 1;
    return null;
  }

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
  // Evict oldest if full
  if (memoryCache.size >= CACHE_MAX_ENTRIES) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey) memoryCache.delete(oldestKey);
  }

  const now = Date.now();
  memoryCache.set(fingerprint, {
    response: data.response,
    provider: data.provider,
    model: data.model,
    createdAt: now,
    expiresAt: now + ttlMs,
    hits: 0,
  });
}

/**
 * Clears the prompt cache (useful in tests or admin actions).
 */
export function clearPromptCache(): void {
  memoryCache.clear();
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
