import { prisma } from '@/lib/db/prisma';

/**
 * Live per-model statistics for the catalogue.
 *
 * A model card that says nothing about how it is behaving is a list of
 * names. These are the numbers a caller actually wants before they pick one:
 * how long it has been taking, how often it worked, and how much it costs.
 *
 * The numbers come from the request log, so they describe what this gateway
 * has seen rather than a benchmark. That is the honest version, and it is
 * also the version that matches what the user will experience.
 */

export interface ModelStats {
  /** Median latency in milliseconds, from recent requests. */
  latencyMs: number | null;
  /** Share of recent requests that succeeded, from 0 to 1. */
  successRate: number | null;
  /** How many requests the sample is based on. */
  samples: number;
}

/**
 * Recent statistics for every model that has been called.
 *
 * Only the recent window is read, because a model that was fast in March and
 * slow today should not be reported as fast. The result is cached in memory
 * for a minute because the catalogue page asks for it on every render.
 *
 * The counts and the median are computed by the database rather than by
 * pulling every request row into the process and sorting it here. The same
 * answer comes back, but the rows never cross the wire.
 */
const WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

let cache: { at: number; stats: Map<string, ModelStats> } | null = null;
const CACHE_TTL_MS = 60_000;

/** The median latency per model, over the same window as the counts. */
type MedianRow = { modelSlug: string; median: number | null };

export async function getModelStats(): Promise<Map<string, ModelStats>> {
  if (cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.stats;

  const stats = new Map<string, ModelStats>();
  const since = new Date(Date.now() - WINDOW_MS);

  try {
    // Three reads that run side by side: the totals per model, the failures
    // per model, and the median latency per model. All three are answered by
    // the database, so the request rows never cross the wire.
    const [totals, failures, medians] = await Promise.all([
      prisma.gatewayRequest.groupBy({
        by: ['modelSlug'],
        where: { createdAt: { gte: since } },
        _count: { _all: true },
      }),
      prisma.gatewayRequest.groupBy({
        by: ['modelSlug'],
        where: { createdAt: { gte: since }, status: 'FAILURE' },
        _count: { _all: true },
      }),
      prisma.$queryRaw<MedianRow[]>`
        SELECT "modelSlug",
               percentile_cont(0.5) WITHIN GROUP (ORDER BY "latencyMs")::float8 AS median
        FROM "GatewayRequest"
        WHERE "createdAt" >= ${since} AND "latencyMs" > 0
        GROUP BY "modelSlug"
      `,
    ]);

    const failuresBySlug = new Map(failures.map((row) => [row.modelSlug, row._count._all]));
    const medianBySlug = new Map<string, number | null>();
    for (const row of medians) {
      medianBySlug.set(row.modelSlug, row.median === null ? null : Math.round(row.median));
    }

    for (const row of totals) {
      const samples = row._count._all;
      const failed = failuresBySlug.get(row.modelSlug) ?? 0;
      stats.set(row.modelSlug, {
        latencyMs: medianBySlug.get(row.modelSlug) ?? null,
        successRate: samples > 0 ? (samples - failed) / samples : null,
        samples,
      });
    }
  } catch (err: unknown) {
    // A statistics read must not take the catalogue down. The cards render
    // without a latency figure.
    console.warn('[Gateway] Could not read model statistics:', (err as Error).message);
  }

  cache = { at: Date.now(), stats };
  return stats;
}

/** Clears the cache, so the next read is fresh. */
export function invalidateModelStats(): void {
  cache = null;
}
