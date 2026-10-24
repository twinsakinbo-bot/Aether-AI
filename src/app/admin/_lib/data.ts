import { prisma } from '@/lib/db/prisma';
import type {
  AdminModel,
  AdminProvider,
  AdminProviderOption,
  DailyUsagePoint,
  ProviderEventRow,
  RecentGatewayRequest,
  UsageTotals,
} from '@/components/admin/types';

/**
 * Admin reads.
 *
 * These are admin-wide, so they query Prisma directly instead of going through
 * the user scoped usage route. Every read is wrapped so a database problem
 * leaves the page usable with empty data rather than a stack trace.
 *
 * A stored API key never leaves the server. Providers are read with the key
 * reduced to a boolean.
 */

/** Providers with their catalogue size. */
export async function readProviders(): Promise<AdminProvider[]> {
  try {
    const providers = await prisma.provider.findMany({
      orderBy: [{ priority: 'asc' }, { isSystem: 'asc' }, { createdAt: 'asc' }],
      select: {
        id: true,
        name: true,
        displayName: true,
        type: true,
        apiUrl: true,
        model: true,
        apiKey: true,
        priority: true,
        isEnabled: true,
        isSystem: true,
        logoUrl: true,
      },
    });

    const [counts, offeringCounts] = await Promise.all([
      prisma.gatewayModel.groupBy({
        by: ['providerId'],
        _count: { _all: true },
      }),
      prisma.gatewayOffering.groupBy({
        by: ['providerId'],
        _count: { _all: true },
      }),
    ]);
    const countByProvider = new Map(counts.map((c) => [c.providerId, c._count._all]));
    const offeringByProvider = new Map(offeringCounts.map((c) => [c.providerId, c._count._all]));

    return providers.map((p) => ({
      id: p.id,
      name: p.name,
      displayName: p.displayName,
      type: p.type,
      apiUrl: p.apiUrl,
      model: p.model,
      hasApiKey: Boolean(p.apiKey && p.apiKey.trim()),
      priority: p.priority,
      isEnabled: p.isEnabled,
      isSystem: p.isSystem,
      logoUrl: p.logoUrl,
      modelCount: countByProvider.get(p.id) ?? 0,
      offeringCount: offeringByProvider.get(p.id) ?? 0,
    }));
  } catch {
    return [];
  }
}

/** Just the provider ids and names, for the model form. */
export async function readProviderOptions(): Promise<AdminProviderOption[]> {
  try {
    const providers = await prisma.provider.findMany({
      orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
      select: { id: true, name: true, displayName: true, isEnabled: true },
    });
    return providers;
  } catch {
    return [];
  }
}

/** The whole catalogue, enabled entries included. */
export async function readModels(): Promise<AdminModel[]> {
  try {
    const models = await prisma.gatewayModel.findMany({
      orderBy: [{ sortOrder: 'asc' }, { displayName: 'asc' }],
      select: {
        id: true,
        slug: true,
        displayName: true,
        description: true,
        providerId: true,
        upstreamModel: true,
        contextWindow: true,
        maxOutputTokens: true,
        inputPricePerMillion: true,
        outputPricePerMillion: true,
        isFree: true,
        isEnabled: true,
        isAutoSelectable: true,
        tier: true,
        capabilities: true,
        sortOrder: true,
        provider: {
          select: { id: true, name: true, displayName: true, isEnabled: true },
        },
        offerings: {
          select: { providerId: true, upstreamModel: true, isPrimary: true, isLive: true },
        },
      },
    });
    return models;
  } catch {
    return [];
  }
}

export interface OverviewData {
  providersTotal: number;
  providersEnabled: number;
  modelsTotal: number;
  modelsPublished: number;
  modelsAutoSelectable: number;
  requestsThisMonth: number;
  tokensThisMonth: number;
  recentEvents: ProviderEventRow[];
}

/** Headline counts for the overview page. */
export async function readOverview(): Promise<OverviewData> {
  const monthStart = startOfMonth();

  const [providersTotal, providersEnabled, modelsTotal, modelsPublished, modelsAutoSelectable] =
    await Promise.all([
      safeCount(() => prisma.provider.count()),
      safeCount(() => prisma.provider.count({ where: { isEnabled: true } })),
      safeCount(() => prisma.gatewayModel.count()),
      safeCount(() => prisma.gatewayModel.count({ where: { isEnabled: true } })),
      safeCount(() =>
        prisma.gatewayModel.count({ where: { isEnabled: true, isAutoSelectable: true } })
      ),
    ]);

  const [requestsThisMonth, tokensThisMonth, recentEvents] = await Promise.all([
    safeCount(() =>
      prisma.gatewayRequest.count({ where: { createdAt: { gte: monthStart } } })
    ),
    safeSum(() =>
      prisma.gatewayRequest.aggregate({
        where: { createdAt: { gte: monthStart } },
        _sum: { totalTokens: true },
      })
    ),
    readRecentEvents(),
  ]);

  return {
    providersTotal,
    providersEnabled,
    modelsTotal,
    modelsPublished,
    modelsAutoSelectable,
    requestsThisMonth,
    tokensThisMonth,
    recentEvents,
  };
}

/** The latest provider events, newest first. */
export async function readRecentEvents(limit = 8): Promise<ProviderEventRow[]> {
  try {
    const events = await prisma.providerEvent.findMany({
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: {
        id: true,
        provider: true,
        model: true,
        status: true,
        statusCode: true,
        latencyMs: true,
        createdAt: true,
        providerRecord: { select: { displayName: true } },
      },
    });

    return events.map((e) => ({
      id: e.id,
      provider: e.provider,
      providerName: e.providerRecord?.displayName ?? null,
      model: e.model,
      status: e.status,
      statusCode: e.statusCode,
      latencyMs: e.latencyMs,
      createdAt: e.createdAt.toISOString(),
    }));
  } catch {
    return [];
  }
}

export interface AdminUsage {
  totals: UsageTotals;
  daily: DailyUsagePoint[];
  recent: RecentGatewayRequest[];
}

/** Month totals, the daily token history, and the most recent requests. */
export async function readUsage(days = 30): Promise<AdminUsage> {
  const monthStart = startOfMonth();
  const totals: UsageTotals = { requests: 0, tokens: 0, errors: 0, avgLatencyMs: 0 };

  try {
    const [aggregate, errors] = await Promise.all([
      prisma.gatewayRequest.aggregate({
        where: { createdAt: { gte: monthStart } },
        _count: { _all: true },
        _sum: { totalTokens: true, latencyMs: true },
      }),
      prisma.gatewayRequest.count({
        where: { createdAt: { gte: monthStart }, status: 'FAILURE' },
      }),
    ]);

    const requests = aggregate._count._all;
    const latencySum = aggregate._sum.latencyMs ?? 0;

    totals.requests = requests;
    totals.tokens = aggregate._sum.totalTokens ?? 0;
    totals.errors = errors;
    totals.avgLatencyMs = requests > 0 ? Math.round(latencySum / requests) : 0;
  } catch {
    // Keep the zeroed totals.
  }

  const [daily, recent] = await Promise.all([readDailyUsage(days), readRecentRequests(50)]);

  return { totals, daily, recent };
}

/** Token totals per day for the last `days` days. */
export async function readDailyUsage(days = 30): Promise<DailyUsagePoint[]> {
  const buckets = new Map<string, DailyUsagePoint>();
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  start.setUTCDate(start.getUTCDate() - (days - 1));

  for (let i = days - 1; i >= 0; i--) {
    const day = new Date();
    day.setUTCHours(0, 0, 0, 0);
    day.setUTCDate(day.getUTCDate() - i);
    buckets.set(day.toISOString().slice(0, 10), {
      date: day.toISOString().slice(0, 10),
      tokens: 0,
      requests: 0,
      errors: 0,
    });
  }

  try {
    // Bounded so a very busy month cannot pull an unbounded number of rows.
    const rows = await prisma.gatewayRequest.findMany({
      where: { createdAt: { gte: start } },
      orderBy: { createdAt: 'asc' },
      take: 50000,
      select: { createdAt: true, totalTokens: true, status: true },
    });

    for (const row of rows) {
      const key = row.createdAt.toISOString().slice(0, 10);
      const bucket = buckets.get(key);
      if (!bucket) continue;
      bucket.tokens += row.totalTokens;
      bucket.requests += 1;
      if (row.status === 'FAILURE') bucket.errors += 1;
    }
  } catch {
    // An empty chart is better than a broken page.
  }

  return [...buckets.values()];
}

/** The most recent gateway requests, newest first. */
export async function readRecentRequests(limit = 50): Promise<RecentGatewayRequest[]> {
  try {
    const rows = await prisma.gatewayRequest.findMany({
      orderBy: { createdAt: 'desc' },
      take: Math.min(200, Math.max(1, limit)),
      select: {
        id: true,
        createdAt: true,
        modelSlug: true,
        provider: true,
        upstreamModel: true,
        status: true,
        statusCode: true,
        latencyMs: true,
        inputTokens: true,
        outputTokens: true,
        totalTokens: true,
        fallbackTriggered: true,
        errorMessage: true,
        endpoint: true,
        user: { select: { email: true } },
        apiKey: { select: { name: true } },
      },
    });

    return rows.map((r) => ({
      id: r.id,
      createdAt: r.createdAt.toISOString(),
      modelSlug: r.modelSlug,
      provider: r.provider,
      upstreamModel: r.upstreamModel,
      status: r.status,
      statusCode: r.statusCode,
      latencyMs: r.latencyMs,
      inputTokens: r.inputTokens,
      outputTokens: r.outputTokens,
      totalTokens: r.totalTokens,
      fallbackTriggered: r.fallbackTriggered,
      errorMessage: r.errorMessage,
      endpoint: r.endpoint,
      account: r.user?.email ?? null,
      keyName: r.apiKey?.name ?? null,
    }));
  } catch {
    return [];
  }
}

/** First day of the current UTC month. */
function startOfMonth(now: Date = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

async function safeCount(fn: () => Promise<number>): Promise<number> {
  try {
    return await fn();
  } catch {
    return 0;
  }
}

async function safeSum(fn: () => Promise<{ _sum: { totalTokens: number | null } }>): Promise<number> {
  try {
    const aggregate = await fn();
    return aggregate._sum.totalTokens ?? 0;
  } catch {
    return 0;
  }
}
