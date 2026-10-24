import { prisma } from '@/lib/db/prisma';

export interface ModelRanking {
  rank: number;
  slug: string;
  displayName: string;
  vendor: string;
  group: string;
  tier: string;
  isFree: boolean;
  totalTokens: number;
  requestCount: number;
  successRate: number;
  avgLatencyMs: number;
}

const RANKINGS_CACHE_TTL_MS = 30_000;
let rankingsCache: { items: ModelRanking[]; expiresAt: number } = { items: [], expiresAt: 0 };

export async function getModelRankings(limit = 50): Promise<ModelRanking[]> {
  const isTest = Boolean(process.env.VITEST);
  if (!isTest && rankingsCache.expiresAt > Date.now() && rankingsCache.items.length > 0) {
    return rankingsCache.items.slice(0, limit);
  }
  try {
    // Aggregate past 30 days of traffic
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    const [aggregates, models] = await Promise.all([
      prisma.gatewayRequest.groupBy({
        by: ['modelSlug', 'status'],
        where: { createdAt: { gte: thirtyDaysAgo } },
        _sum: { totalTokens: true, latencyMs: true },
        _count: { _all: true },
      }),
      prisma.gatewayModel.findMany({
        where: { isEnabled: true },
        select: {
          slug: true,
          displayName: true,
          vendor: true,
          group: true,
          tier: true,
          isFree: true,
        },
      }),
    ]);

    const modelMap = new Map(models.map((m) => [m.slug, m]));

    // Combine success and failure stats per model
    const statsMap = new Map<
      string,
      { tokens: number; requests: number; successes: number; latencySum: number }
    >();

    for (const agg of aggregates) {
      const slug = agg.modelSlug;
      const current = statsMap.get(slug) || { tokens: 0, requests: 0, successes: 0, latencySum: 0 };
      const requests = agg._count._all;
      const tokens = agg._sum.totalTokens ?? 0;
      const latency = agg._sum.latencyMs ?? 0;

      current.requests += requests;
      current.tokens += tokens;
      current.latencySum += latency;
      if (agg.status === 'SUCCESS') {
        current.successes += requests;
      }
      statsMap.set(slug, current);
    }

    const ranked: ModelRanking[] = [];

    for (const [slug, stats] of statsMap.entries()) {
      const model = modelMap.get(slug);
      if (!model) continue;

      ranked.push({
        rank: 0,
        slug,
        displayName: model.displayName,
        vendor: model.vendor || 'Unknown',
        group: model.group || 'Other',
        tier: model.tier,
        isFree: model.isFree,
        totalTokens: stats.tokens,
        requestCount: stats.requests,
        successRate: stats.requests > 0 ? stats.successes / stats.requests : 1,
        avgLatencyMs: stats.requests > 0 ? Math.round(stats.latencySum / stats.requests) : 0,
      });
    }

    // Sort by tokens descending, then request count
    ranked.sort((a, b) => b.totalTokens - a.totalTokens || b.requestCount - a.requestCount);

    // If there is minimal past traffic, fill with featured catalogue models so rankings look vibrant
    if (ranked.length < 10) {
      const existingSlugs = new Set(ranked.map((r) => r.slug));
      for (const model of models) {
        if (existingSlugs.has(model.slug)) continue;
        ranked.push({
          rank: 0,
          slug: model.slug,
          displayName: model.displayName,
          vendor: model.vendor || 'Unknown',
          group: model.group || 'Other',
          tier: model.tier,
          isFree: model.isFree,
          totalTokens: 0,
          requestCount: 0,
          successRate: 1,
          avgLatencyMs: 0,
        });
        if (ranked.length >= limit) break;
      }
    }

    const result = ranked.slice(0, limit).map((item, index) => ({
      ...item,
      rank: index + 1,
    }));
    if (!isTest && result.length > 0) {
      rankingsCache = { items: result, expiresAt: Date.now() + RANKINGS_CACHE_TTL_MS };
    }
    return result;
  } catch (err: unknown) {
    console.warn('[Rankings] could not load rankings:', (err as Error).message);
    return [];
  }
}
