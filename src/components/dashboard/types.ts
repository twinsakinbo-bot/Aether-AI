/**
 * Shapes returned by the dashboard API routes.
 *
 * These mirror `/api/keys` and `/api/usage`. Dates arrive as ISO strings
 * because the routes serialise them with `NextResponse.json`.
 */

/** One row from `GET /api/keys`. The plaintext secret is never in here. */
export interface ApiKeyRecord {
  id: string;
  name: string;
  keyPrefix: string;
  planOverride: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  _count: { requests: number };
}

/** The response of `POST /api/keys`. `key` is the plaintext secret, shown once. */
export interface CreatedApiKey {
  id: string;
  name: string;
  keyPrefix: string;
  createdAt: string;
  key: string;
}

/** The allowance and consumption of the caller's plan. */
export interface QuotaSnapshot {
  planSlug: string;
  monthlyTokens: number;
  monthlyRequests: number;
  usedTokens: number;
  usedRequests: number;
  remainingTokens: number;
  remainingRequests: number;
  periodStart: string;
  periodEnd: string;
}

/** One day of the daily history. */
export interface DailyUsagePoint {
  date: string;
  tokens: number;
  requests: number;
  errors: number;
}

export type RequestStatus = 'SUCCESS' | 'FAILURE';

/** One row of the request log. */
export interface RequestLogEntry {
  id: string;
  modelSlug: string;
  provider: string;
  upstreamModel: string;
  status: RequestStatus;
  statusCode: number | null;
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  fallbackTriggered: boolean;
  errorMessage: string | null;
  createdAt: string;
}

/** The full body of `GET /api/usage`. */
export interface UsagePayload {
  quota: QuotaSnapshot;
  daily: DailyUsagePoint[];
  requests: RequestLogEntry[];
}
