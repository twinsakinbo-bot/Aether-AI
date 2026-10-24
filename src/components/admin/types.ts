/**
 * Shapes shared by the admin dashboard.
 *
 * These mirror what the admin API returns. The API never sends a stored API
 * key, so a provider carries `hasApiKey` instead of `apiKey` and nothing in
 * this file can hold a secret.
 */

export interface AdminProvider {
  id: string;
  /** Slug, e.g. "groq". */
  name: string;
  displayName: string;
  /** "openai-compatible" | "vercel-gateway". */
  type: string;
  apiUrl: string | null;
  /** Default model used when the caller does not name one. */
  model: string;
  /** True when a key is stored on the server. The key itself is never sent. */
  hasApiKey: boolean;
  /** Lower numbers are tried first. */
  priority: number;
  isEnabled: boolean;
  /** Seeded providers cannot be deleted. */
  isSystem: boolean;
  modelCount: number;
  /** Offerings this provider serves, including alternates and fallbacks. */
  offeringCount?: number;
  logoUrl?: string | null;
}

export interface AdminModel {
  id: string;
  /** Published id, e.g. "aether-llama-3-3-70b". */
  slug: string;
  displayName: string;
  description: string | null;
  providerId: string;
  /** The real model id at the provider. */
  upstreamModel: string;
  contextWindow: number;
  maxOutputTokens: number;
  inputPricePerMillion: number;
  outputPricePerMillion: number;
  isFree: boolean;
  isEnabled: boolean;
  isAutoSelectable: boolean;
  tier: string;
  /** Comma separated, e.g. "chat,vision,tools". */
  capabilities: string | null;
  sortOrder: number;
  provider: {
    id: string;
    name: string;
    displayName: string;
    isEnabled: boolean;
  };
  offerings?: Array<{
    providerId: string;
    upstreamModel: string;
    isPrimary: boolean;
    isLive: boolean;
  }>;
}

export interface AdminProviderOption {
  id: string;
  name: string;
  displayName: string;
  isEnabled: boolean;
}

export interface DailyUsagePoint {
  /** YYYY-MM-DD in UTC. */
  date: string;
  tokens: number;
  requests: number;
  errors: number;
}

export interface UsageTotals {
  requests: number;
  tokens: number;
  errors: number;
  avgLatencyMs: number;
}

export interface RecentGatewayRequest {
  id: string;
  createdAt: string;
  modelSlug: string;
  provider: string;
  upstreamModel: string | null;
  status: string;
  statusCode: number | null;
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  fallbackTriggered: boolean;
  errorMessage: string | null;
  endpoint: string | null;
  /** The account the request was made on. */
  account: string | null;
  /** The key the request was made with. */
  keyName: string | null;
}

export interface ProviderEventRow {
  id: string;
  provider: string;
  providerName: string | null;
  model: string;
  status: string;
  statusCode: number | null;
  latencyMs: number;
  createdAt: string;
}
