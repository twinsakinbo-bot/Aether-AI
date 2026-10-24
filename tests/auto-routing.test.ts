import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/**
 * Automatic model selection.
 *
 * `model: "auto"` lets the gateway choose. The catalogue is large and most of
 * its models are in the same tier, so the tiebreak is what decides what a
 * user actually gets. An earlier version scored price alone, which meant
 * every free model tied and the picker chose one at random.
 */

const prismaMock = vi.hoisted(() => ({
  provider: { findMany: vi.fn(), count: vi.fn() },
  gatewayModel: { findMany: vi.fn(), count: vi.fn() },
  $executeRaw: vi.fn(),
}));

vi.mock('@/lib/db/prisma', () => ({ prisma: prismaMock }));

vi.mock('@/lib/gateway/providers', () => ({ getEnabledProviders: vi.fn() }));

import { autoSelectModel } from '@/lib/gateway/router';

function row(overrides: Record<string, unknown> = {}) {
  return {
    slug: 'aether-model',
    displayName: 'Model',
    description: null,
    tier: 'balanced',
    capabilities: 'chat',
    contextWindow: 128000,
    maxOutputTokens: 4096,
    isFree: false,
    isEnabled: true,
    isAutoSelectable: true,
    upstreamModel: 'upstream/model',
    upstreamSignature: 'model',
    providerId: 'p1',
    inputPricePerMillion: 0,
    outputPricePerMillion: 0,
    sortOrder: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
    provider: { name: 'openrouter', isEnabled: true },
    // No offering rows, so the model is from before the offering table was
    // built and is not filtered out.
    offerings: [],
    ...overrides,
  };
}

function setRows(rows: Array<Record<string, unknown>>) {
  prismaMock.gatewayModel.findMany.mockResolvedValue(rows as never);
}

beforeEach(() => {
  setRows([]);
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('autoSelectModel', () => {
  it('prefers a balanced model when the request says nothing', async () => {
    setRows([
      row({ slug: 'aether-fast', tier: 'fast', contextWindow: 4096, capabilities: 'chat' }),
      row({ slug: 'aether-balanced', tier: 'balanced', contextWindow: 128000, capabilities: 'chat,tools' }),
      row({ slug: 'aether-quality', tier: 'quality', contextWindow: 200000, capabilities: 'chat' }),
    ]);

    const model = await autoSelectModel({});

    expect(model?.slug).toBe('aether-balanced');
  });

  it('does not let price alone decide', async () => {
    // A free model is cheap, but a balanced model that is the right default
    // should still win.
    setRows([
      row({ slug: 'aether-free', tier: 'fast', isFree: true, contextWindow: 4096, capabilities: 'chat' }),
      row({ slug: 'aether-balanced', tier: 'balanced', contextWindow: 128000, capabilities: 'chat,tools', inputPricePerMillion: 0.5 }),
    ]);

    const model = await autoSelectModel({ prefersFree: false });

    expect(model?.slug).toBe('aether-balanced');
  });

  it('breaks a tie between free models by context and capability', async () => {
    // Every free model is in the fast tier, so the tier cannot order them.
    setRows([
      row({ slug: 'aether-tiny', tier: 'fast', isFree: true, contextWindow: 4096, capabilities: 'chat' }),
      row({ slug: 'aether-large', tier: 'fast', isFree: true, contextWindow: 262144, capabilities: 'chat,tools' }),
    ]);

    const model = await autoSelectModel({ prefersFree: true });

    expect(model?.slug).toBe('aether-large');
  });

  it('picks a vision model for a request with an image', async () => {
    setRows([
      row({ slug: 'aether-plain', tier: 'balanced', contextWindow: 128000, capabilities: 'chat' }),
      row({ slug: 'aether-vision', tier: 'vision', contextWindow: 128000, capabilities: 'chat,vision' }),
    ]);

    const model = await autoSelectModel({ hasImages: true });

    expect(model?.slug).toBe('aether-vision');
  });

  it('picks a reasoning model when a reasoning budget is asked for', async () => {
    setRows([
      row({ slug: 'aether-plain', tier: 'balanced', contextWindow: 128000, capabilities: 'chat' }),
      row({ slug: 'aether-reasoner', tier: 'balanced', contextWindow: 128000, capabilities: 'chat,reasoning' }),
    ]);

    const model = await autoSelectModel({ wantsReasoning: true });

    // Reasoning is a capability. The tier says how fast and how good a model
    // is, not what it can do.
    expect(model?.slug).toBe('aether-reasoner');
  });

  it('only considers free models for a plan that cannot pay', async () => {
    setRows([
      row({ slug: 'aether-paid', tier: 'balanced', isFree: false, contextWindow: 128000 }),
      row({ slug: 'aether-free', tier: 'fast', isFree: true, contextWindow: 128000 }),
    ]);

    const model = await autoSelectModel({ prefersFree: true });

    expect(model?.slug).toBe('aether-free');

    // The filter is in the query, not applied afterwards.
    const where = prismaMock.gatewayModel.findMany.mock.calls[0][0].where;
    expect(where.isFree).toBe(true);
  });

  it('skips a model whose provider is switched off', async () => {
    setRows([
      row({ slug: 'aether-off', tier: 'balanced', provider: { name: 'openrouter', isEnabled: false } }),
      row({ slug: 'aether-on', tier: 'fast', provider: { name: 'groq', isEnabled: true } }),
    ]);

    const model = await autoSelectModel({});

    expect(model?.slug).toBe('aether-on');
  });

  it('returns nothing when the catalogue is empty', async () => {
    setRows([]);

    expect(await autoSelectModel({})).toBeNull();
  });
});
