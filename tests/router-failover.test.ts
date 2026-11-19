import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/**
 * Router failover.
 *
 * The failover ladder is the product. A request goes to the model that was
 * asked for, then to the same model on another provider, then to another
 * model of the same tier. If that chain does not work, a single rate limit
 * or dead listing takes down every request for a model, which is the thing
 * the gateway exists to prevent.
 *
 * The providers are mocked here, so each one can be made to fail in a
 * specific way.
 */

const prismaMock = vi.hoisted(() => ({
  provider: { findMany: vi.fn(), count: vi.fn() },
  gatewayModel: {
    findMany: vi.fn(),
    findUnique: vi.fn(),
    count: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
  },
  gatewayOffering: {
    findMany: vi.fn(),
    updateMany: vi.fn(),
  },
  $executeRaw: vi.fn(),
}));

vi.mock('@/lib/db/prisma', () => ({ prisma: prismaMock }));

const providerMock = vi.hoisted(() => ({
  getProviderByName: vi.fn(),
  buildProviderClient: vi.fn(),
}));

vi.mock('@/lib/gateway/providers', () => providerMock);

const catalogMock = vi.hoisted(() => ({
  disableModel: vi.fn(),
  markOfferingUnavailable: vi.fn(),
}));

vi.mock('@/lib/gateway/catalog', () => catalogMock);

import { resolveCandidates, routeGenerate, routeStream } from '@/lib/gateway/router';
import { PermanentProviderError, TemporaryProviderError } from '@/lib/ai/errors';

/** A catalogue row as the router reads it. */
function modelRow(overrides: Record<string, unknown> = {}) {
  return {
    slug: 'aether-llama-3-3-70b',
    displayName: 'Llama 3.3 70b',
    tier: 'balanced',
    capabilities: 'chat,tools',
    contextWindow: 131072,
    maxOutputTokens: 8192,
    isFree: false,
    isAutoSelectable: true,
    upstreamModel: 'llama-3.3-70b-instruct',
    upstreamSignature: 'llama-3-3-70b',
    providerId: 'p1',
    id: 'm1',
    sortOrder: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
    provider: { name: 'vercel', isEnabled: true },
    ...overrides,
  };
}

const RESOLVED = {
  slug: 'aether-llama-3-3-70b',
  displayName: 'Llama 3.3 70b',
  tier: 'balanced',
  capabilities: ['chat', 'tools'],
  contextWindow: 131072,
  maxOutputTokens: 8192,
  isFree: false,
  providerName: 'vercel',
  upstreamModel: 'llama-3.3-70b-instruct',
  providerId: 'p1',
  modelId: 'm1',
};

/** A provider client that fails with the given error. */
function failingClient(error: Error) {
  return {
    name: 'vercel',
    model: 'llama-3.3-70b-instruct',
    isAvailable: () => true,
    generateResponse: vi.fn(async () => {
      throw error;
    }),
    streamResponse: async function* () {
      throw error;
    },
  };
}

/** A provider client that answers. */
function workingClient(name = 'vercel', model = 'llama-3.3-70b-instruct') {
  return {
    name,
    model,
    isAvailable: () => true,
    generateResponse: vi.fn(async () => ({
      content: `answer from ${name}`,
      provider: name,
      model,
      usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 },
      finishReason: 'stop',
      latencyMs: 12,
    })),
    streamResponse: vi.fn(async function* () {
      yield { type: 'text' as const, content: `answer from ${name}` };
      yield { type: 'done' as const, provider: name, model };
    }),
  };
}

/** The rows the mocked database holds. Tests set this per case. */
let rows: Array<Record<string, unknown>> = [];

beforeEach(() => {
  rows = [];

  // The router reads the requested model with findUnique and the
  // alternatives with findMany. Both come from the same set of rows.
  prismaMock.gatewayModel.findUnique.mockImplementation(async (args: unknown) => {
    const where = (args as { where?: { slug?: string } }).where;
    if (where?.slug) {
      return (rows.find((r) => r.slug === where.slug) as never) ?? null;
    }
    return null;
  });
  prismaMock.gatewayModel.findMany.mockImplementation(async (args: unknown) => {
    const where = (args as { where?: Record<string, unknown> }).where ?? {};
    let out = rows;
    if (typeof where.slug === 'string') {
      out = out.filter((r) => r.slug !== where.slug);
    }
    if (typeof where.upstreamSignature === 'string') {
      out = out.filter((r) => r.upstreamSignature === where.upstreamSignature);
    }
    if (typeof where.tier === 'string') {
      out = out.filter((r) => r.tier === where.tier);
    }
    if (where.providerId && typeof where.providerId === 'object') {
      const not = (where.providerId as { not?: string }).not;
      if (not) out = out.filter((r) => r.providerId !== not);
    }
    return out as never;
  });
  // The offering table records which providers serve a model. The rows in
  // this test have no offering rows, so the catalogue row is what the router
  // goes on.
  prismaMock.gatewayOffering.findMany.mockResolvedValue([] as never);
  providerMock.getProviderByName.mockResolvedValue({
    id: 'p1',
    name: 'vercel',
    displayName: 'Vercel',
    type: 'vercel-gateway',
    apiUrl: 'https://example.test/v1/chat/completions',
    model: 'llama-3.3-70b-instruct',
    apiKey: 'key',
    priority: 0,
    isEnabled: true,
    isSystem: true,
  } as never);
  providerMock.buildProviderClient.mockReturnValue(null as never);
  catalogMock.disableModel.mockResolvedValue(undefined as never);
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('resolveCandidates', () => {
  it('offers the requested model first', async () => {
    rows = [modelRow()];
    providerMock.buildProviderClient.mockReturnValue(workingClient() as never);

    const candidates = await resolveCandidates(RESOLVED);

    expect(candidates.length).toBeGreaterThan(0);
    expect(candidates[0].model.slug).toBe('aether-llama-3-3-70b');
    expect(candidates[0].isSubstitute).toBe(false);
  });

  it('offers another model of the same tier as a substitute', async () => {
    rows = [
      modelRow(),
      modelRow({
        slug: 'aether-llama-3-1-70b',
        upstreamModel: 'llama-3.1-70b',
        upstreamSignature: 'llama-3-1-70b',
        providerId: 'p2',
        provider: { name: 'openrouter', isEnabled: true },
      }),
    ];
    providerMock.buildProviderClient.mockReturnValue(workingClient() as never);

    const candidates = await resolveCandidates(RESOLVED);

    expect(candidates.length).toBe(2);
    expect(candidates[1].isSubstitute).toBe(true);
  });

  it('skips a provider that is switched off', async () => {
    rows = [modelRow()];
    providerMock.getProviderByName.mockResolvedValue({
      id: 'p1',
      name: 'vercel',
      displayName: 'Vercel',
      type: 'vercel-gateway',
      apiUrl: null,
      model: 'm',
      apiKey: 'key',
      priority: 0,
      isEnabled: false,
      isSystem: true,
    } as never);
    providerMock.buildProviderClient.mockReturnValue(workingClient() as never);

    const candidates = await resolveCandidates(RESOLVED);

    expect(candidates).toHaveLength(0);
  });
});

describe('routeGenerate', () => {
  it('answers when the first provider works', async () => {
    rows = [modelRow()];
    providerMock.buildProviderClient.mockReturnValue(workingClient() as never);

    const outcome = await routeGenerate(RESOLVED, [{ role: 'user', content: 'hi' }]);

    expect(outcome.response.content).toBe('answer from vercel');
    expect(outcome.substitute).toBe(false);
  });

  it('moves to the next candidate when the provider returns a 404', async () => {
    // A provider can list a model and then stop serving it. The request is
    // fine, so another candidate should try.
    rows = [
      modelRow(),
      modelRow({
        slug: 'aether-llama-3-1-70b',
        upstreamModel: 'llama-3.1-70b',
        upstreamSignature: 'llama-3-1-70b',
        providerId: 'p2',
        provider: { name: 'openrouter', isEnabled: true },
      }),
    ];

    const broken = failingClient(new TemporaryProviderError('no provider serves this model', 'vercel', 404));
    const healthy = workingClient('openrouter', 'llama-3.1-70b');

    providerMock.buildProviderClient
      .mockReturnValueOnce(broken as never)
      .mockReturnValueOnce(healthy as never);

    const outcome = await routeGenerate(RESOLVED, [{ role: 'user', content: 'hi' }]);

    expect(outcome.provider).toBe('openrouter');
    expect(outcome.substitute).toBe(true);
  });

  it('moves to the next candidate on a rate limit', async () => {
    rows = [
      modelRow(),
      modelRow({
        slug: 'aether-llama-3-1-70b',
        upstreamModel: 'llama-3.1-70b',
        upstreamSignature: 'llama-3-1-70b',
        providerId: 'p2',
        provider: { name: 'openrouter', isEnabled: true },
      }),
    ];

    providerMock.buildProviderClient
      .mockReturnValueOnce(failingClient(new TemporaryProviderError('rate limit', 'vercel', 429)) as never)
      .mockReturnValueOnce(workingClient('openrouter', 'llama-3.1-70b') as never);

    const outcome = await routeGenerate(RESOLVED, [{ role: 'user', content: 'hi' }]);

    expect(outcome.provider).toBe('openrouter');
  });

  it('gives up immediately when the request itself is malformed', async () => {
    rows = [modelRow()];
    providerMock.buildProviderClient.mockReturnValue(
      failingClient(new PermanentProviderError('bad request', 'vercel', 400)) as never
    );

    await expect(routeGenerate(RESOLVED, [{ role: 'user', content: 'hi' }])).rejects.toThrow(
      /bad request/
    );
  });

  it('takes a model out of the catalogue when its provider will not serve it', async () => {
    rows = [
      modelRow(),
      modelRow({
        slug: 'aether-llama-3-1-70b',
        upstreamModel: 'llama-3.1-70b',
        upstreamSignature: 'llama-3-1-70b',
        providerId: 'p2',
        provider: { name: 'openrouter', isEnabled: true },
      }),
    ];

    providerMock.buildProviderClient
      .mockReturnValueOnce(failingClient(new TemporaryProviderError('gone', 'vercel', 404)) as never)
      .mockReturnValueOnce(workingClient('openrouter', 'llama-3.1-70b') as never);

    await routeGenerate(RESOLVED, [{ role: 'user', content: 'hi' }]);

    // The backend is marked as unable to serve this model, rather than the
    // model being taken out of the catalogue. Another backend serves the same
    // model, and the model must stay published for it.
    expect(catalogMock.markOfferingUnavailable).toHaveBeenCalledWith('m1', 'p1');
  });

  it('marks a backend that refuses the model as unable to serve it', async () => {
    rows = [modelRow()];

    providerMock.buildProviderClient.mockReturnValue(
      failingClient(new TemporaryProviderError('not allowed', 'vercel', 403)) as never
    );

    await routeGenerate(RESOLVED, [{ role: 'user', content: 'hi' }]).catch(() => undefined);

    // A provider on a free tier lists every model and refuses the paid ones.
    // Asking it first on every request costs a round trip for nothing.
    expect(catalogMock.markOfferingUnavailable).toHaveBeenCalledWith('m1', 'p1');
  });

  it('sends the resolved upstream model, not the provider default', async () => {
    rows = [modelRow()];
    const client = workingClient();
    providerMock.buildProviderClient.mockReturnValue(client as never);

    await routeGenerate(RESOLVED, [{ role: 'user', content: 'hi' }]);

    // The catalogue maps a published id to a specific model on a specific
    // provider. Without this the provider would use whatever model its own
    // row names, and every published id would be a lie.
    expect(client.generateResponse).toHaveBeenCalledWith(
      [{ role: 'user', content: 'hi' }],
      expect.objectContaining({ model: 'llama-3.3-70b-instruct' })
    );
  });
});

describe('routeStream', () => {
  it('streams the answer from the first provider that works', async () => {
    rows = [modelRow()];
    providerMock.buildProviderClient.mockReturnValue(workingClient() as never);

    const chunks: string[] = [];
    for await (const chunk of routeStream(RESOLVED, [{ role: 'user', content: 'hi' }])) {
      if (chunk.type === 'text') chunks.push(chunk.content || '');
    }

    expect(chunks.join('')).toBe('answer from vercel');
  });

  it('fails over before any text has been sent', async () => {
    rows = [
      modelRow(),
      modelRow({
        slug: 'aether-llama-3-1-70b',
        upstreamModel: 'llama-3.1-70b',
        upstreamSignature: 'llama-3-1-70b',
        providerId: 'p2',
        provider: { name: 'openrouter', isEnabled: true },
      }),
    ];

    providerMock.buildProviderClient
      .mockReturnValueOnce(failingClient(new TemporaryProviderError('gone', 'vercel', 404)) as never)
      .mockReturnValueOnce(workingClient('openrouter', 'llama-3.1-70b') as never);

    const chunks: string[] = [];
    for await (const chunk of routeStream(RESOLVED, [{ role: 'user', content: 'hi' }])) {
      if (chunk.type === 'text') chunks.push(chunk.content || '');
    }

    expect(chunks.join('')).toBe('answer from openrouter');
  });

  it('sends the resolved upstream model when streaming too', async () => {
    rows = [modelRow()];
    const client = workingClient();
    providerMock.buildProviderClient.mockReturnValue(client as never);

    for await (const _chunk of routeStream(RESOLVED, [{ role: 'user', content: 'hi' }])) {
      // drain
    }

    expect(client.streamResponse).toHaveBeenCalledWith(
      [{ role: 'user', content: 'hi' }],
      expect.objectContaining({ model: 'llama-3.3-70b-instruct' })
    );
  });

  it('emits the canonical substitute modelSlug on both routeGenerate and routeStream failover', async () => {
    rows = [
      modelRow(),
      modelRow({
        id: 'm2',
        slug: 'aether-qwen-2-5-72b',
        upstreamModel: 'qwen-2.5-72b',
        upstreamSignature: 'qwen-2-5-72b',
        providerId: 'p2',
        provider: { name: 'openrouter', isEnabled: true },
      }),
    ];

    providerMock.buildProviderClient
      .mockReturnValueOnce(failingClient(new TemporaryProviderError('rate limited', 'vercel', 429)) as never)
      .mockReturnValueOnce(workingClient('openrouter', 'qwen-2.5-72b') as never);

    const outcome = await routeGenerate(RESOLVED, [{ role: 'user', content: 'hi' }]);
    expect(outcome.substitute).toBe(true);
    expect(outcome.modelSlug).toBe('aether-qwen-2-5-72b');

    providerMock.buildProviderClient
      .mockReturnValueOnce(failingClient(new TemporaryProviderError('rate limited', 'vercel', 429)) as never)
      .mockReturnValueOnce(workingClient('openrouter', 'qwen-2.5-72b') as never);

    const streamModelSlugs: string[] = [];
    for await (const chunk of routeStream(RESOLVED, [{ role: 'user', content: 'hi' }])) {
      if (chunk.modelSlug) streamModelSlugs.push(chunk.modelSlug);
    }
    expect(streamModelSlugs).toContain('aether-qwen-2-5-72b');
  });

  it('never substitutes a paid model when prefersFree is enabled, and supports same-provider & cross-tier fallback', async () => {
    const freePrimary = {
      ...RESOLVED,
      slug: 'aether-free-primary',
      tier: 'fast',
      isFree: true,
      upstreamModel: 'free/primary:free',
      providerId: 'p1',
      modelId: 'm-free-1',
    };

    rows = [
      modelRow({
        id: 'm-free-1',
        slug: 'aether-free-primary',
        tier: 'fast',
        isFree: true,
        upstreamModel: 'free/primary:free',
        upstreamSignature: 'free-primary',
        providerId: 'p1',
        provider: { name: 'openrouter', isEnabled: true },
      }),
      modelRow({
        id: 'm-paid-trap',
        slug: 'aether-paid-trap',
        tier: 'fast',
        isFree: false,
        upstreamModel: 'paid/trap',
        upstreamSignature: 'paid-trap',
        providerId: 'p2',
        provider: { name: 'groq', isEnabled: true },
      }),
      modelRow({
        id: 'm-free-same-provider',
        slug: 'aether-free-backup',
        tier: 'balanced',
        isFree: true,
        upstreamModel: 'free/backup:free',
        upstreamSignature: 'free-backup',
        providerId: 'p1',
        provider: { name: 'openrouter', isEnabled: true },
      }),
    ];

    providerMock.buildProviderClient.mockReturnValue(workingClient('openrouter', 'free/backup:free') as never);

    const candidates = await resolveCandidates(freePrimary, { prefersFree: true });
    const slugs = candidates.map((c) => c.model.slug);

    expect(slugs).toContain('aether-free-primary');
    expect(slugs).toContain('aether-free-backup');
    expect(slugs).not.toContain('aether-paid-trap');
  });
});
