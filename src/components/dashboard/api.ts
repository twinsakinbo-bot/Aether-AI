import { onClientSignOut } from '@/lib/supabase/client';
import type {
  ApiKeyRecord,
  CreatedApiKey,
  DailyUsagePoint,
  QuotaSnapshot,
  RequestLogEntry,
  RequestStatus,
  UsagePayload,
} from './types';

/**
 * The dashboard's API client.
 *
 * Every call goes to a real route with the user's Supabase access token, so
 * the dashboard can never show numbers the server did not send. The routes
 * derive the identity from the token, so a caller cannot ask for another
 * account's usage.
 */

export class DashboardApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'DashboardApiError';
    this.status = status;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function readString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function readNullableString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function readNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/**
 * A number that may be absent.
 *
 * A plan can have no monthly cap, no daily ceiling and no sign-up grant, and
 * a missing ceiling is not the same as a ceiling of zero.
 */
function readNullableNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/**
 * Pulls a message out of an error body.
 *
 * The server reports problems as `{ error: "..." }`. A few routes nest the
 * message under `error.message`. Anything else falls back to the status code
 * rather than being rendered to the user as raw JSON.
 */
function readErrorMessage(payload: unknown, fallback: string): string {
  if (!isRecord(payload)) return fallback;
  const error = payload.error;
  if (typeof error === 'string' && error.trim()) return error;
  if (isRecord(error)) {
    const message = error.message;
    if (typeof message === 'string' && message.trim()) return message;
  }
  return fallback;
}

function parseQuota(value: unknown): QuotaSnapshot {
  const raw = isRecord(value) ? value : {};
  return {
    planSlug: readString(raw.planSlug, 'free'),
    monthlyTokens: readNullableNumber(raw.monthlyTokens),
    usedTokens: readNumber(raw.usedTokens),
    remainingTokens: readNullableNumber(raw.remainingTokens),
    signupTokens: readNullableNumber(raw.signupTokens),
    signupUsedTokens: readNumber(raw.signupUsedTokens),
    remainingSignupTokens: readNullableNumber(raw.remainingSignupTokens),
    dailyTokens: readNullableNumber(raw.dailyTokens),
    dailyUsedTokens: readNumber(raw.dailyUsedTokens),
    remainingDailyTokens: readNullableNumber(raw.remainingDailyTokens),
    usedRequests: readNumber(raw.usedRequests),
    periodStart: readString(raw.periodStart),
    periodEnd: readString(raw.periodEnd),
    dayStart: readString(raw.dayStart),
    bonusTokens: readNumber(raw.bonusTokens),
    walletBalanceCents: readNumber(raw.walletBalanceCents),
  };
}

function parseDailyPoint(value: unknown): DailyUsagePoint {
  const raw = isRecord(value) ? value : {};
  return {
    date: readString(raw.date),
    tokens: readNumber(raw.tokens),
    requests: readNumber(raw.requests),
    errors: readNumber(raw.errors),
  };
}

function parseRequestEntry(value: unknown): RequestLogEntry {
  const raw = isRecord(value) ? value : {};
  const status: RequestStatus = raw.status === 'FAILURE' ? 'FAILURE' : 'SUCCESS';
  return {
    id: readString(raw.id),
    modelSlug: readString(raw.modelSlug),
    status,
    statusCode: typeof raw.statusCode === 'number' ? raw.statusCode : null,
    latencyMs: readNumber(raw.latencyMs),
    inputTokens: readNumber(raw.inputTokens),
    outputTokens: readNumber(raw.outputTokens),
    totalTokens: readNumber(raw.totalTokens),
    fallbackTriggered: raw.fallbackTriggered === true,
    errorMessage: readNullableString(raw.errorMessage),
    endpoint: readNullableString(raw.endpoint),
    createdAt: readString(raw.createdAt),
  };
}

function parseApiKey(value: unknown): ApiKeyRecord {
  const raw = isRecord(value) ? value : {};
  const count = isRecord(raw._count) ? raw._count : {};
  return {
    id: readString(raw.id),
    name: readString(raw.name),
    keyPrefix: readString(raw.keyPrefix),
    planOverride: readNullableString(raw.planOverride),
    lastUsedAt: readNullableString(raw.lastUsedAt),
    revokedAt: readNullableString(raw.revokedAt),
    createdAt: readString(raw.createdAt),
    monthlyTokensUsed: readNumber(raw.monthlyTokensUsed),
    _count: { requests: readNumber(count.requests) },
  };
}

/**
 * Performs one authenticated request and unwraps the `data` envelope.
 *
 * The server reports problems as `{ error: "..." }`, and a few routes return
 * that string directly. Anything else is treated as a generic failure rather
 * than being rendered to the user as raw JSON.
 */
export async function apiRequest<T>(path: string, token: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (init?.body) headers.set('Content-Type', 'application/json');

  const response = await fetch(path, {
    ...init,
    headers,
    cache: 'no-store',
  });

  let payload: unknown = null;
  try {
    payload = (await response.json()) as unknown;
  } catch {
    payload = null;
  }

  if (!response.ok) {
    // A 401 means the session is gone, not that the request was wrong. Saying
    // so plainly saves the user from thinking their account is broken.
    const message =
      response.status === 401
        ? 'Your session has expired. Sign in again to continue.'
        : readErrorMessage(payload, `The request failed with status ${response.status}.`);

    throw new DashboardApiError(message, response.status);
  }

  if (isRecord(payload) && 'data' in payload) {
    return payload.data as T;
  }

  return payload as T;
}

/** The caller's gateway API keys. The plaintext secret is never in here. */
export async function fetchApiKeys(token: string): Promise<ApiKeyRecord[]> {
  const data = await apiRequest<unknown>('/api/keys', token);
  return Array.isArray(data) ? data.map(parseApiKey) : [];
}

/**
 * Creates a key and returns the plaintext secret.
 *
 * This is the only moment the secret exists outside the server that made it.
 */
export async function createApiKey(
  token: string,
  name: string,
  budgetTokens?: number | null
): Promise<CreatedApiKey> {
  const data = await apiRequest<unknown>('/api/keys', token, {
    method: 'POST',
    body: JSON.stringify({ name, budgetTokens: budgetTokens || null }),
  });
  const raw = isRecord(data) ? data : {};
  return {
    id: readString(raw.id),
    name: readString(raw.name),
    keyPrefix: readString(raw.keyPrefix),
    createdAt: readString(raw.createdAt),
    planOverride: readNullableString(raw.planOverride),
    key: readString(raw.key),
  };
}

/** Updates an active key's monthly token budget cap. */
export async function updateApiKeyBudget(
  token: string,
  id: string,
  budgetTokens: number | null
): Promise<{ id: string; planOverride: string | null }> {
  const data = await apiRequest<unknown>('/api/keys', token, {
    method: 'PATCH',
    body: JSON.stringify({ id, budgetTokens }),
  });
  const raw = isRecord(data) ? data : {};
  return {
    id: readString(raw.id),
    planOverride: readNullableString(raw.planOverride),
  };
}

/** Revokes a key. The row is kept so the dashboard can show what was revoked. */
export async function revokeApiKey(token: string, id: string): Promise<void> {
  await apiRequest<{ id: string; revoked: boolean }>(
    `/api/keys?id=${encodeURIComponent(id)}`,
    token,
    { method: 'DELETE' }
  );
}

let lastUsagePayload: UsagePayload | null = null;

onClientSignOut(() => {
  lastUsagePayload = null;
});

/** Returns the most recently fetched usage payload for instant client navigation. */
export function getCachedUsage(): UsagePayload | null {
  return lastUsagePayload;
}

/** The allowance, the daily history, and the recent request log. */
export async function fetchUsage(token: string, limit = 100): Promise<UsagePayload> {
  const data = await apiRequest<unknown>(`/api/usage?days=30&limit=${limit}`, token);
  const raw = isRecord(data) ? data : {};
  const parsed: UsagePayload = {
    quota: parseQuota(raw.quota),
    daily: Array.isArray(raw.daily) ? raw.daily.map(parseDailyPoint) : [],
    requests: Array.isArray(raw.requests) ? raw.requests.map(parseRequestEntry) : [],
  };
  lastUsagePayload = parsed;
  return parsed;
}
