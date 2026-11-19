import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';

const prismaMock = vi.hoisted(() => ({
  apiKey: {
    findFirst: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
  },
  gatewayRequest: {
    groupBy: vi.fn(),
  },
}));

const resolveSessionMock = vi.hoisted(() => vi.fn());
const probeMock = vi.hoisted(() => vi.fn());
const syncCatalogMock = vi.hoisted(() => vi.fn());

vi.mock('@/lib/db/prisma', () => ({ prisma: prismaMock }));
vi.mock('@/lib/auth/session', () => ({ resolveSession: resolveSessionMock }));
vi.mock('@/lib/gateway/health-probe', () => ({ runGlobalHealthProbe: probeMock }));
vi.mock('@/lib/gateway/catalog', () => ({ syncCatalog: syncCatalogMock }));

import { listApiKeys, updateApiKeyBudget } from '@/lib/gateway/keys';
import { GET as keysGet, PATCH as keysPatch } from '@/app/api/keys/route';
import { GET as cronGet, POST as cronPost } from '@/app/api/cron/sync/route';
import { parseLiveModelsPayload } from '@/components/gateway/DocsTryIt';
import { resetRateLimits } from '@/lib/security/rate-limiter';

describe('Per-key monthly usage & budget editing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimits();
  });

  it('annotates listed keys with aggregated current-month totalTokens', async () => {
    prismaMock.apiKey.findMany.mockResolvedValue([
      {
        id: 'key-1',
        name: 'Production',
        keyPrefix: 'aether_live_1111',
        planOverride: 'budget:5000000',
        lastUsedAt: null,
        revokedAt: null,
        createdAt: new Date('2026-11-01T00:00:00.000Z'),
        _count: { requests: 12 },
      },
      {
        id: 'key-2',
        name: 'Staging',
        keyPrefix: 'aether_live_2222',
        planOverride: null,
        lastUsedAt: null,
        revokedAt: null,
        createdAt: new Date('2026-11-02T00:00:00.000Z'),
        _count: { requests: 0 },
      },
    ]);
    prismaMock.gatewayRequest.groupBy.mockResolvedValue([
      { apiKeyId: 'key-1', _sum: { totalTokens: 420_500 } },
    ]);

    const result = await listApiKeys('user-1');
    expect(result).toHaveLength(2);
    expect(result[0].monthlyTokensUsed).toBe(420_500);
    expect(result[1].monthlyTokensUsed).toBe(0);
  });

  it('defaults monthlyTokensUsed to 0 cleanly if aggregate query fails', async () => {
    prismaMock.apiKey.findMany.mockResolvedValue([
      {
        id: 'key-1',
        name: 'Prod',
        keyPrefix: 'aether_live_1111',
        planOverride: null,
        lastUsedAt: null,
        revokedAt: null,
        createdAt: new Date('2026-11-01T00:00:00.000Z'),
        _count: { requests: 1 },
      },
    ]);
    prismaMock.gatewayRequest.groupBy.mockRejectedValue(new Error('DB hiccup'));

    const result = await listApiKeys('user-1');
    expect(result[0].monthlyTokensUsed).toBe(0);
  });

  it('preserves existing plan slug when updating or clearing key budget', async () => {
    prismaMock.apiKey.findFirst.mockResolvedValue({
      id: 'key-1',
      planOverride: 'pro:budget:5000000',
    });
    prismaMock.apiKey.update.mockImplementation(async ({ data }: { data: { planOverride: string | null } }) => ({
      id: 'key-1',
      name: 'Prod',
      keyPrefix: 'aether_live_1111',
      planOverride: data.planOverride,
      lastUsedAt: null,
      revokedAt: null,
      createdAt: new Date('2026-11-01T00:00:00.000Z'),
    }));

    const raised = await updateApiKeyBudget('user-1', 'key-1', 25_000_000);
    expect(raised?.planOverride).toBe('pro:budget:25000000');

    const cleared = await updateApiKeyBudget('user-1', 'key-1', null);
    expect(cleared?.planOverride).toBe('pro');
  });

  it('rejects unauthenticated PATCH /api/keys with 401', async () => {
    resolveSessionMock.mockResolvedValue({ isGuest: true, userId: null });
    const req = new NextRequest('http://localhost/api/keys', {
      method: 'PATCH',
      body: JSON.stringify({ id: 'key-1', budgetTokens: 1_000_000 }),
    });
    const res = await keysPatch(req);
    expect(res.status).toBe(401);
  });

  it('rejects invalid budgets on PATCH /api/keys with 400 and forwards valid edits', async () => {
    resolveSessionMock.mockResolvedValue({ isGuest: false, userId: 'user-1' });
    const badReq = new NextRequest('http://localhost/api/keys', {
      method: 'PATCH',
      body: JSON.stringify({ id: 'key-1', budgetTokens: -50 }),
    });
    expect((await keysPatch(badReq)).status).toBe(400);

    prismaMock.apiKey.findFirst.mockResolvedValue({ id: 'key-1', planOverride: null });
    prismaMock.apiKey.update.mockResolvedValue({
      id: 'key-1',
      name: 'Prod',
      keyPrefix: 'aether_live_1111',
      planOverride: 'budget:10000000',
      lastUsedAt: null,
      revokedAt: null,
      createdAt: new Date('2026-11-01T00:00:00.000Z'),
    });

    const goodReq = new NextRequest('http://localhost/api/keys', {
      method: 'PATCH',
      body: JSON.stringify({ id: 'key-1', budgetTokens: 10_000_000 }),
    });
    const goodRes = await keysPatch(goodReq);
    expect(goodRes.status).toBe(200);
    const body = await goodRes.json();
    expect(body.data.planOverride).toBe('budget:10000000');

    prismaMock.apiKey.findMany.mockResolvedValue([]);
    const listRes = await keysGet(new NextRequest('http://localhost/api/keys'));
    expect(listRes.status).toBe(200);
  });
});

describe('Scheduled cron sync endpoint', () => {
  const originalSecret = process.env.CRON_SECRET;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    if (originalSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = originalSecret;
  });

  it('fails closed with 503 when CRON_SECRET is missing', async () => {
    delete process.env.CRON_SECRET;
    const res = await cronGet(new NextRequest('http://localhost/api/cron/sync'));
    expect(res.status).toBe(503);
  });

  it('rejects missing or invalid bearer tokens with 401', async () => {
    process.env.CRON_SECRET = 'super-secret-cron-value';
    const noAuth = await cronGet(new NextRequest('http://localhost/api/cron/sync'));
    expect(noAuth.status).toBe(401);

    const wrongAuth = await cronPost(
      new NextRequest('http://localhost/api/cron/sync', {
        method: 'POST',
        headers: { authorization: 'Bearer wrong-token' },
      })
    );
    expect(wrongAuth.status).toBe(401);
  });

  it('runs probe and catalog sync and returns non-leaking aggregate summary when authorized', async () => {
    process.env.CRON_SECRET = 'super-secret-cron-value';
    probeMock.mockResolvedValue([
      { name: 'secret-supplier', displayName: 'Secret Supplier', status: 'HEALTHY', latencyMs: 42, statusCode: 200, checkedAt: '2026-11-17T00:00:00Z' },
      { name: 'backup-supplier', displayName: 'Backup Supplier', status: 'DEGRADED', latencyMs: 2800, statusCode: 429, checkedAt: '2026-11-17T00:00:00Z' },
    ]);
    syncCatalogMock.mockResolvedValue({
      added: 4,
      updated: 18,
      disabled: 1,
      perProvider: [
        { name: 'secret-supplier', listed: 20, serving: 18, reachable: true },
        { name: 'backup-supplier', listed: 10, serving: 4, reachable: true },
      ],
    });

    const res = await cronGet(
      new NextRequest('http://localhost/api/cron/sync', {
        headers: { authorization: 'Bearer super-secret-cron-value' },
      })
    );
    expect(res.status).toBe(200);
    const payload = await res.json();
    expect(payload.ok).toBe(true);
    expect(payload.probe).toEqual({ total: 2, healthy: 1, degraded: 1, down: 0 });
    expect(payload.catalog).toEqual({
      added: 4,
      updated: 18,
      disabled: 1,
      providersTotal: 2,
      providersReachable: 2,
    });
    // Must never leak supplier names in response JSON
    const serialized = JSON.stringify(payload);
    expect(serialized).not.toContain('secret-supplier');
    expect(serialized).not.toContain('Secret Supplier');
  });
});

describe('Docs live model payload parsing', () => {
  it('filters to chat models, skips virtual auto entries, prioritizes free models, and deduplicates slugs', () => {
    const parsed = parseLiveModelsPayload({
      object: 'list',
      data: [
        { id: 'auto', aether: { name: 'Aether Auto Router', vendor: 'Aether', kind: 'chat', free: true } },
        { id: 'aether-auto', aether: { name: 'Aether Auto Alias', vendor: 'Aether', kind: 'chat', free: true } },
        { id: 'aether-flux-img', aether: { name: 'Flux', kind: 'image', free: true } },
        { id: 'aether-paid-pro', aether: { name: 'Paid Pro', vendor: 'Acme', kind: 'chat', free: false, context_window: 200_000 } },
        { id: 'aether-free-fast', aether: { name: 'Free Fast', vendor: 'Beta', kind: 'chat', free: true, context_window: 128_000 } },
        { id: 'aether-free-fast', aether: { name: 'Duplicate', vendor: 'Beta', kind: 'chat', free: true } },
        { id: '' },
      ],
    });

    expect(parsed.map((m) => m.slug)).toEqual(['aether-free-fast', 'aether-paid-pro']);
    expect(parsed[0].isFree).toBe(true);
    expect(parsed[1].isFree).toBe(false);
  });

  it('returns empty array on empty or invalid responses without inventing placeholders', () => {
    expect(parseLiveModelsPayload(null)).toEqual([]);
    expect(parseLiveModelsPayload({ data: [] })).toEqual([]);
  });
});
