import { prisma } from '@/lib/db/prisma';

/**
 * The gateway's own health.
 *
 * The status page answers "is the gateway working", not "who is serving my
 * request". The backends are the operator's business, so what is reported is
 * the gateway: how many models it is serving, whether requests are going
 * through, and how fast they come back.
 */

export interface GatewayStatus {
  /** The models the gateway is serving right now. */
  modelsPublished: number;
  /** The free models among them. */
  freeModels: number;
  /** Requests served in the last day. */
  requests24h: number;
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
}

const STATUS_CACHE_TTL_MS = 20_000;
const statusCache = new Map<number, { data: GatewayStatus; expiresAt: number }>();

export async function readStatus(days = 7): Promise<GatewayStatus> {
  const isTest = Boolean(process.env.VITEST);
  if (!isTest) {
    const cached = statusCache.get(days);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }
  }

  const empty: GatewayStatus = {
    modelsPublished: 0,
    freeModels: 0,
    requests24h: 0,
    successRate: 1,
    p50LatencyMs: 0,
    p95LatencyMs: 0,
    peakDay: null,
    daily: [],
    healthy: false,
  };

  try {
    const since = new Date();
    since.setUTCHours(0, 0, 0, 0);
    since.setUTCDate(since.getUTCDate() - (days - 1));

    const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const [published, freeModels, recent, last24h, buckets] = await Promise.all([
      prisma.gatewayModel.count({ where: { isEnabled: true } }),
      prisma.gatewayModel.count({ where: { isEnabled: true, isFree: true } }),
      prisma.gatewayRequest.findMany({
        where: { createdAt: { gte: since } },
        select: { createdAt: true, status: true, latencyMs: true, totalTokens: true },
        take: 20000,
      }),
      prisma.gatewayRequest.findMany({
        where: { createdAt: { gte: dayAgo } },
        select: { status: true, latencyMs: true },
        take: 5000,
      }),
      Promise.resolve([] as { date: string; requests: number; errors: number; tokens: number }[]),
    ]);

    // The day buckets.
    const byDay = new Map<string, { date: string; requests: number; errors: number; tokens: number }>();
    for (let i = days - 1; i >= 0; i--) {
      const day = new Date();
      day.setUTCHours(0, 0, 0, 0);
      day.setUTCDate(day.getUTCDate() - i);
      const key = day.toISOString().slice(0, 10);
      byDay.set(key, { date: key, requests: 0, errors: 0, tokens: 0 });
    }
    for (const row of recent) {
      const key = row.createdAt.toISOString().slice(0, 10);
      const bucket = byDay.get(key);
      if (!bucket) continue;
      bucket.requests += 1;
      bucket.tokens += row.totalTokens;
      if (row.status === 'FAILURE') bucket.errors += 1;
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

    const percentile = (list: number[], fraction: number): number => {
      if (list.length === 0) return 0;
      const index = Math.min(list.length - 1, Math.floor(list.length * fraction));
      return Math.round(list[index]);
    };

    const result: GatewayStatus = {
      modelsPublished: published,
      freeModels,
      requests24h: last24h.length,
      successRate: last24h.length === 0 ? 1 : (last24h.length - failures) / last24h.length,
      p50LatencyMs: percentile(latencies, 0.5),
      p95LatencyMs: percentile(latencies, 0.95),
      peakDay: peak && peak.requests > 0 ? peak : null,
      daily,
      healthy: true,
    };
    if (!isTest) {
      statusCache.set(days, { data: result, expiresAt: Date.now() + STATUS_CACHE_TTL_MS });
    }
    return result;
  } catch {
    return empty;
  }
}
