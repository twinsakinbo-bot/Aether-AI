import { prisma } from '@/lib/db/prisma';
import { getEnabledProviders, decryptProviderKey, chatCompletionsUrl, isKeylessProvider } from './providers';
import { clearProviderCircuitCooldown, markProviderCircuitCooldown } from './router';

export interface ProviderHealthReport {
  name: string;
  displayName: string;
  status: 'HEALTHY' | 'DEGRADED' | 'DOWN';
  latencyMs: number;
  statusCode: number | null;
  checkedAt: string;
  errorMessage?: string;
}

const probeCache = new Map<string, ProviderHealthReport>();
let lastGlobalProbeAt = 0;
let inFlightGlobalProbe: Promise<ProviderHealthReport[]> | null = null;
const PROBE_TTL_MS = 45_000; // 45 seconds

/**
 * The columns a probe needs from a provider row.
 *
 * This is the shape `getEnabledProviders` already returns, so the probe can
 * take a row it was handed instead of reading the database again.
 */
export type ProbeProviderRow = {
  id: string;
  name: string;
  displayName: string;
  apiUrl: string | null;
  model: string;
  apiKey: string | null;
  isEnabled: boolean;
};

async function probeProvider(
  name: string,
  known?: ProbeProviderRow,
  force = false
): Promise<ProviderHealthReport> {
  const cached = probeCache.get(name);
  if (!force && cached && Date.now() - new Date(cached.checkedAt).getTime() < PROBE_TTL_MS) {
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

  if (!provider || !provider.isEnabled) {
    const report: ProviderHealthReport = {
      name,
      displayName: provider?.displayName || name,
      status: 'DOWN',
      latencyMs: 0,
      statusCode: null,
      checkedAt: new Date().toISOString(),
      errorMessage: 'Provider is disabled or not configured.',
    };
    probeCache.set(name, report);
    return report;
  }

  const isKeyless = isKeylessProvider(provider.name) || isKeylessProvider(provider.apiUrl);
  const plainKey = decryptProviderKey(provider.apiKey);
  if (!plainKey && !isKeyless) {
    const report: ProviderHealthReport = {
      name,
      displayName: provider.displayName,
      status: 'DOWN',
      latencyMs: 0,
      statusCode: null,
      checkedAt: new Date().toISOString(),
      errorMessage: 'Provider API key is missing or unauthenticated.',
    };
    probeCache.set(name, report);
    return report;
  }

  const targetUrl = chatCompletionsUrl(provider.apiUrl);
  if (!targetUrl) {
    const report: ProviderHealthReport = {
      name,
      displayName: provider.displayName,
      status: 'DOWN',
      latencyMs: 0,
      statusCode: null,
      checkedAt: new Date().toISOString(),
      errorMessage: 'Invalid API URL configuration.',
    };
    probeCache.set(name, report);
    return report;
  }

  const startedAt = Date.now();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 4000);

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (plainKey) {
      headers.Authorization = `Bearer ${plainKey}`;
    }

    const probeModel =
      isKeyless && provider.name.toLowerCase().includes('pollinations')
        ? 'openai-fast'
        : provider.model;

    // Lightweight probe using minimal tokens
    const res = await fetch(targetUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: probeModel,
        messages: [{ role: 'user', content: 'ping' }],
        max_tokens: 1,
      }),
      redirect: 'error',
      signal: controller.signal,
    });

    // Always drain/cancel the response body so sockets are released cleanly
    void res.body?.cancel().catch(() => {});

    clearTimeout(timeoutId);
    const latencyMs = Date.now() - startedAt;

    let status: 'HEALTHY' | 'DEGRADED' | 'DOWN' = 'HEALTHY';
    if (res.status >= 500 || res.status === 401 || res.status === 403) {
      status = 'DOWN';
    } else if (res.status === 429 || res.status === 404 || latencyMs > 2500) {
      status = 'DEGRADED';
    } else if (!res.ok && res.status !== 400 && res.status !== 422) {
      status = 'DOWN';
    }

    if (status === 'HEALTHY') {
      clearProviderCircuitCooldown(provider.name);
    } else if (status === 'DOWN') {
      markProviderCircuitCooldown(provider.name, 60_000);
    } else if (status === 'DEGRADED' && res.status !== 404) {
      // Do not wildcard-cooldown an entire provider over a model-specific 404
      markProviderCircuitCooldown(provider.name, 30_000);
    }

    const report: ProviderHealthReport = {
      name: provider.name,
      displayName: provider.displayName,
      status,
      latencyMs,
      statusCode: res.status,
      checkedAt: new Date().toISOString(),
    };

    probeCache.set(name, report);
    return report;
  } catch (err: unknown) {
    clearTimeout(timeoutId);
    const latencyMs = Date.now() - startedAt;
    const isTimeout = (err as Error).name === 'AbortError';

    const report: ProviderHealthReport = {
      name: provider.name,
      displayName: provider.displayName,
      status: isTimeout ? 'DEGRADED' : 'DOWN',
      latencyMs,
      statusCode: isTimeout ? 408 : 503,
      checkedAt: new Date().toISOString(),
      errorMessage: isTimeout ? 'Probe timed out after 4000ms' : 'Upstream probe request failed.',
    };

    markProviderCircuitCooldown(provider.name, isTimeout ? 30_000 : 60_000);

    probeCache.set(name, report);
    return report;
  }
}

/**
 * Runs a probe across all enabled providers and caches their health metrics.
 */
export async function runGlobalHealthProbe(force = false): Promise<ProviderHealthReport[]> {
  if (!force && inFlightGlobalProbe) {
    return inFlightGlobalProbe;
  }

  const run = (async () => {
    const providers = await getEnabledProviders();
    // The rows are handed straight to the probe, so the probe does not read
    // them from the database one at a time.
    const reports = await Promise.all(providers.map((p) => probeProvider(p.name, p, force)));
    lastGlobalProbeAt = Date.now();
    return reports;
  })();

  if (!force) {
    inFlightGlobalProbe = run.finally(() => {
      inFlightGlobalProbe = null;
    });
    return inFlightGlobalProbe;
  }

  return run;
}

/**
 * Reads cached provider health snapshots without triggering live upstream inference probes.
 */
export async function getCachedProviderHealthStatus(): Promise<{
  reports: ProviderHealthReport[];
  healthyCount: number;
  total: number;
}> {
  const providers = await getEnabledProviders();
  const reports = providers.map((p) => {
    return (
      probeCache.get(p.name) || {
        name: p.name,
        displayName: p.displayName,
        status: 'HEALTHY' as const,
        latencyMs: 0,
        statusCode: 200,
        checkedAt: new Date().toISOString(),
      }
    );
  });

  const healthyCount = reports.filter((r) => r.status === 'HEALTHY').length;
  return {
    reports,
    healthyCount,
    total: reports.length,
  };
}

/**
 * Returns the latest health reports from memory or initiates a fresh background probe.
 */
export async function getProviderHealthStatus(): Promise<{
  reports: ProviderHealthReport[];
  healthyCount: number;
  total: number;
}> {
  if (Date.now() - lastGlobalProbeAt > PROBE_TTL_MS) {
    void runGlobalHealthProbe().catch(() => {});
  }

  return getCachedProviderHealthStatus();
}
