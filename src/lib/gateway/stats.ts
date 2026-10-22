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

const EMPTY: ModelStats = { latencyMs: null, successRate: null, samples: 0 };

/**
 * Recent statistics for every model that has been called.
 *
 * Only the recent window is read, because a model that was fast in March and
 * slow today should not be reported as fast. The window is short enough that
 * the query stays cheap, and the result is cached in memory for a minute
 * because the catalogue page asks for it on every render.
 */
const WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

let cache: { at: number; stats: Map<string, ModelStats> } | null = null;
const CACHE_TTL_MS = 60_000;

export async function getModelStats(): Promise<Map<string, ModelStats>> {
  if (cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.stats;

  const stats = new Map<string, ModelStats>();

  try {
    const rows = await prisma.gatewayRequest.findMany({
      where: { createdAt: { gte: new Date(Date.now() - WINDOW_MS) } },
      select: {
        modelSlug: true,
        latencyMs: true,
        status: true,
      },
      take: 20_000,
    });

    const grouped = new Map<string, { latencies: number[]; ok: number; total: number }>();

    for (const row of rows) {
      let entry = grouped.get(row.modelSlug);
      if (!entry) {
        entry = { latencies: [], ok: 0, total: 0 };
        grouped.set(row.modelSlug, entry);
      }
      entry.total += 1;
      if (row.status === 'SUCCESS') entry.ok += 1;
      if (row.latencyMs > 0) entry.latencies.push(row.latencyMs);
    }

    for (const [slug, entry] of grouped) {
      entry.latencies.sort((a, b) => a - b);
      const middle = Math.floor(entry.latencies.length / 2);
      const median =
        entry.latencies.length === 0
          ? null
          : entry.latencies.length % 2 === 1
            ? entry.latencies[middle]
            : Math.round((entry.latencies[middle - 1] + entry.latencies[middle]) / 2);

      stats.set(slug, {
        latencyMs: median,
        successRate: entry.total > 0 ? entry.ok / entry.total : null,
        samples: entry.total,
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
