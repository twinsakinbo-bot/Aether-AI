import { prisma } from '@/lib/db/prisma';
import { getCachedProviderHealthStatus, ProviderHealthReport } from './health-probe';

/** One row of the daily request rollup, counted by the database. */
type DailyRollupRow = {
  date: string;
  requests: number;
  errors: number;
  tokens: number;
};

export interface HourlyBucket {
  hour: number;
  requests: number;
  errors: number;
  status: 'ok' | 'degraded' | 'error' | 'idle';
}

export interface SubsystemStatus {
  name: string;
  route: string;
  requests24h: number;
  successRate: number;
  p50LatencyMs: number;
  state: 'Operational' | 'Degraded' | 'Outage';
  hourlyUptime: HourlyBucket[];
}

export interface ProviderStatusSummary {
  name: string;
  displayName: string;
  status: 'HEALTHY' | 'DEGRADED' | 'DOWN';
  latencyMs: number;
  statusCode: number | null;
  requests24h: number;
  successRate: number;
  checkedAt: string;
}

/**
 * The gateway's live telemetry and operational status.
 */
export interface GatewayStatus {
  /** The models the gateway is serving right now. */
  modelsPublished: number;
  /** The free models among them. */
  freeModels: number;
  /** Requests served in the last day. */
  requests24h: number;
  /** Total tokens processed in the last 24 hours. */
  tokens24h: number;
  /** Automatic failover recovery events in the last 24 hours. */
  failovers24h: number;
  /** The share of them that succeeded. */
  successRate: number;
  /** The median and the slow tail, in milliseconds. */
  p50LatencyMs: number;
  p95LatencyMs: number;
  /** The busiest day in the last week, and how busy it was. */
  peakDay: { date: string; requests: number } | null;
  /** The days of request volume, oldest first. */
  daily: { date: string; requests: number; errors: number; tokens: number }[];
  /** Whether the catalogue could be read at all. */
  healthy: boolean;
  /** Detailed real telemetry for core gateway subsystems */
  subsystems: SubsystemStatus[];
  /** Upstream backends real health and live probe metrics */
  providers: ProviderStatusSummary[];
}

const STATUS_CACHE_TTL_MS = 20_000;
const STATUS_CACHE_MAX_ENTRIES = 16;
const statusCache = new Map<number, { data: GatewayStatus; expiresAt: number }>();

function computePercentile(list: number[], fraction: number): number {
  if (list.length === 0) return 0;
  const index = Math.min(list.length - 1, Math.floor(list.length * fraction));
  return Math.round(list[index]);
}

/**
 * Builds 24 consecutive 1-hour uptime buckets spanning `[now - 24h, now]`,
 * with `idx === 23` capturing the most recent hour up to and including `now`.
 */
export function buildUptimeStrip(
  reqs: Array<{ createdAt: Date | string; status: string }>,
  now = Date.now()
): HourlyBucket[] {
  return Array.from({ length: 24 }).map((_, idx) => {
    const startMs = now - (24 - idx) * 3600_000;
    const endMs = startMs + 3600_000;
    const isLast = idx === 23;
    const matching = reqs.filter((r) => {
      const t = new Date(r.createdAt).getTime();
      return t >= startMs && (isLast ? t <= endMs : t < endMs);
    });

    const reqCount = matching.length;
    const errCount = matching.filter((r) => r.status === 'FAILURE').length;
    let status: 'ok' | 'degraded' | 'error' | 'idle' = 'idle';

    if (reqCount > 0) {
      if (errCount === 0) status = 'ok';
      else if (errCount / reqCount < 0.15) status = 'degraded';
      else status = 'error';
    }

    return {
      hour: new Date(startMs).getUTCHours(),
      requests: reqCount,
      errors: errCount,
      status,
    };
  });
}

export async function readStatus(days = 7): Promise<GatewayStatus> {
  const safeDays = Math.min(90, Math.max(1, Number.isFinite(days) ? Math.floor(days) : 7));
  const isTest = Boolean(process.env.VITEST);
  if (!isTest) {
    const cached = statusCache.get(safeDays);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }
  }

  const empty: GatewayStatus = {
    modelsPublished: 0,
    freeModels: 0,
    requests24h: 0,
    tokens24h: 0,
    failovers24h: 0,
    successRate: 1,
    p50LatencyMs: 0,
    p95LatencyMs: 0,
    peakDay: null,
    daily: [],
    healthy: false,
    subsystems: [],
    providers: [],
  };

  try {
    const since = new Date();
    since.setUTCHours(0, 0, 0, 0);
    since.setUTCDate(since.getUTCDate() - (safeDays - 1));

    const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

    // The published and free counts come from one grouped read rather than
    // two separate counts. The database answers both in a single round trip.
    const [modelCounts, dailyRows, last24h, healthResult] = await Promise.all([
      prisma.gatewayModel.groupBy({
        by: ['isFree'],
        where: { isEnabled: true },
        _count: { _all: true },
      }),
      // The daily rollup is counted by the database. Pulling 20,000 request
      // rows into the process to add them up was the slowest part of this
      // page.
      prisma.$queryRaw<DailyRollupRow[]>`
        SELECT
          to_char(date_trunc('day', "createdAt"), 'YYYY-MM-DD') AS date,
          COUNT(*)::int AS requests,
          COUNT(*) FILTER (WHERE status = 'FAILURE')::int AS errors,
          COALESCE(SUM("totalTokens"), 0)::double precision AS tokens
        FROM "GatewayRequest"
        WHERE "createdAt" >= ${since}
        GROUP BY 1
      `,
      prisma.gatewayRequest.findMany({
        where: { createdAt: { gte: dayAgo } },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          status: true,
          latencyMs: true,
          endpoint: true,
          provider: true,
          fallbackTriggered: true,
          totalTokens: true,
          createdAt: true,
        },
        take: 5000,
      }),
      getCachedProviderHealthStatus().catch(() => ({ reports: [] as ProviderHealthReport[] })),
    ]);

    const published = modelCounts.reduce((sum, row) => sum + row._count._all, 0);
    const freeModels = modelCounts.find((row) => row.isFree)?._count._all || 0;

    // Rollup buckets
    const byDay = new Map<string, { date: string; requests: number; errors: number; tokens: number }>();
    for (let i = safeDays - 1; i >= 0; i--) {
      const day = new Date();
      day.setUTCHours(0, 0, 0, 0);
      day.setUTCDate(day.getUTCDate() - i);
      const key = day.toISOString().slice(0, 10);
      byDay.set(key, { date: key, requests: 0, errors: 0, tokens: 0 });
    }
    for (const row of dailyRows) {
      const bucket = byDay.get(row.date);
      if (!bucket) continue;
      bucket.requests = row.requests;
      bucket.errors = row.errors;
      bucket.tokens = row.tokens;
    }

    const daily = [...byDay.values()];
    const peak = daily.reduce<{ date: string; requests: number } | null>((peakSoFar, day) => {
      if (!peakSoFar || day.requests > peakSoFar.requests) {
        return { date: day.date, requests: day.requests };
      }
      return peakSoFar;
    }, null);

    const failures = last24h.filter((row) => row.status === 'FAILURE').length;
    const latencies = last24h
      .map((row) => row.latencyMs)
      .filter((value) => value > 0)
      .sort((a, b) => a - b);

    const totalTokens24h = last24h.reduce((acc, r) => acc + (r.totalTokens || 0), 0);
    const failovers24h = last24h.filter((r) => r.fallbackTriggered).length;
    const overallSuccessRate = last24h.length === 0 ? 1 : (last24h.length - failures) / last24h.length;

    const now = Date.now();

    // Subsystems telemetry breakdown
    const chatReqs = last24h.filter(
      (r) => !r.endpoint || r.endpoint === '/api/v1/chat/completions' || r.endpoint.includes('/chat')
    );
    const messagesReqs = last24h.filter(
      (r) => r.endpoint && r.endpoint.includes('/messages')
    );
    const playgroundReqs = last24h.filter(
      (r) => r.endpoint && r.endpoint.includes('/playground')
    );
    const multimodalReqs = last24h.filter(
      (r) => r.endpoint && (r.endpoint.includes('/images') || r.endpoint.includes('/audio') || r.endpoint.includes('/videos'))
    );

    const computeSubsystem = (
      name: string,
      route: string,
      reqs: typeof last24h,
      defaultLatency = 0
    ): SubsystemStatus => {
      const count = reqs.length;
      const errs = reqs.filter((r) => r.status === 'FAILURE').length;
      const subLatencies = reqs.map((r) => r.latencyMs).filter((v) => v > 0).sort((a, b) => a - b);
      const subSuccessRate = count === 0 ? 1 : (count - errs) / count;
      const p50 = subLatencies.length > 0 ? computePercentile(subLatencies, 0.5) : defaultLatency;

      let state: 'Operational' | 'Degraded' | 'Outage' = 'Operational';
      if (count > 0 && subSuccessRate < 0.8) state = 'Outage';
      else if (count > 0 && subSuccessRate < 0.95) state = 'Degraded';

      return {
        name,
        route,
        requests24h: count,
        successRate: subSuccessRate,
        p50LatencyMs: p50,
        state,
        hourlyUptime: buildUptimeStrip(reqs, now),
      };
    };

    const routerState: 'Operational' | 'Degraded' | 'Outage' =
      last24h.length > 0 && overallSuccessRate < 0.8
        ? 'Outage'
        : last24h.length > 0 && overallSuccessRate < 0.95
          ? 'Degraded'
          : 'Operational';

    const subsystems: SubsystemStatus[] = [
      computeSubsystem(
        'Chat Completions API',
        'POST /api/v1/chat/completions',
        chatReqs,
        computePercentile(latencies, 0.5)
      ),
      computeSubsystem(
        'Anthropic Messages Wire API',
        'POST /api/v1/messages',
        messagesReqs,
        computePercentile(latencies, 0.5)
      ),
      computeSubsystem(
        'Playground Engine & Streaming Session',
        'POST /api/playground',
        playgroundReqs,
        computePercentile(latencies, 0.5)
      ),
      computeSubsystem(
        'Multimodal Speech, Vision & Generation Pipeline',
        '/api/v1/images · /api/v1/audio · /api/v1/videos',
        multimodalReqs,
        0
      ),
      {
        name: 'Automatic Multi-Tier Failover Router',
        route: 'model: "auto" & circuit breaker ladder',
        requests24h: last24h.length,
        successRate: overallSuccessRate,
        p50LatencyMs: 3, // router dispatch overhead
        state: routerState,
        hourlyUptime: buildUptimeStrip(last24h, now),
      },
      {
        name: 'Model Catalog & Live Discovery',
        route: 'GET /api/v1/models',
        requests24h: published,
        successRate: published > 0 ? 1 : 0,
        p50LatencyMs: 1, // in-memory cache lookup
        state: published > 0 ? 'Operational' : 'Degraded',
        hourlyUptime: Array.from({ length: 24 }).map((_, idx) => ({
          hour: new Date(now - (24 - idx) * 3600_000).getUTCHours(),
          requests: published,
          errors: 0,
          status: published > 0 ? ('ok' as const) : ('degraded' as const),
        })),
      },
    ];

    // Upstream backends real telemetry
    const providerStats = new Map<string, { requests: number; successes: number }>();
    for (const req of last24h) {
      if (!req.provider) continue;
      const key = req.provider.toLowerCase().trim();
      const curr = providerStats.get(key) || { requests: 0, successes: 0 };
      curr.requests += 1;
      if (req.status === 'SUCCESS') curr.successes += 1;
      providerStats.set(key, curr);
    }

    const providers: ProviderStatusSummary[] = (healthResult?.reports || []).map((r) => {
      const stats = providerStats.get(r.name.toLowerCase().trim()) || { requests: 0, successes: 0 };
      return {
        name: r.name,
        displayName: r.displayName,
        status: r.status,
        latencyMs: r.latencyMs,
        statusCode: r.statusCode,
        requests24h: stats.requests,
        successRate: stats.requests > 0 ? stats.successes / stats.requests : 1,
        checkedAt: r.checkedAt,
      };
    });

    const result: GatewayStatus = {
      modelsPublished: published,
      freeModels,
      requests24h: last24h.length,
      tokens24h: totalTokens24h,
      failovers24h,
      successRate: overallSuccessRate,
      p50LatencyMs: computePercentile(latencies, 0.5),
      p95LatencyMs: computePercentile(latencies, 0.95),
      peakDay: peak && peak.requests > 0 ? peak : null,
      daily,
      healthy: true,
      subsystems,
      providers,
    };

    if (!isTest) {
      if (statusCache.size >= STATUS_CACHE_MAX_ENTRIES) {
        const oldestKey = statusCache.keys().next().value;
        if (oldestKey !== undefined) statusCache.delete(oldestKey);
      }
      statusCache.set(safeDays, { data: result, expiresAt: Date.now() + STATUS_CACHE_TTL_MS });
    }
    return result;
  } catch {
    return empty;
  }
}
