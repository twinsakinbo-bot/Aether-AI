import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/**
 * Live catalogue discovery.
 *
 * The catalogue is built by asking each provider what it serves and
 * collapsing the answers onto one entry per model. The upstream responses are
 * mocked here with the real shapes the two providers return, because the
 * shapes differ: Vercel uses `context_window`, `pricing.{input,output}` and a
 * `tags` array, while OpenRouter uses `context_length`,
 * `pricing.{prompt,completion}` and an `architecture` object.
 *
 * Getting this wrong is expensive in both directions. If the pricing field is
 * read wrongly, every model looks free and the free tier pays for metered
 * inference. If the deduplication is too weak, the same model shows up three
 * times in the catalogue.
 */

const prismaMock = vi.hoisted(() => ({
  provider: { findMany: vi.fn(), count: vi.fn() },
  gatewayModel: {
    findMany: vi.fn(),
    count: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
  },
  $executeRaw: vi.fn(),
}));

vi.mock('@/lib/db/prisma', () => ({
  prisma: prismaMock,
}));

vi.mock('@/lib/gateway/providers', () => ({
  getEnabledProviders: vi.fn(),
}));

import { discoverModels, syncCatalog } from '@/lib/gateway/catalog';
import { getEnabledProviders } from '@/lib/gateway/providers';

const vercelRow = {
  id: 'p1',
  name: 'vercel',
  displayName: 'Vercel AI Gateway',
  type: 'vercel-gateway',
  apiUrl: 'https://ai-gateway.vercel.sh/v1/chat/completions',
  model: 'x',
  apiKey: 'key-vercel',
  priority: 0,
  isEnabled: true,
  isSystem: true,
};

const openrouterRow = {
  id: 'p2',
  name: 'openrouter',
  displayName: 'OpenRouter',
  type: 'openai-compatible',
  apiUrl: 'https://openrouter.ai/api/v1/chat/completions',
  model: 'x',
  apiKey: 'key-openrouter',
  priority: 1,
  isEnabled: true,
  isSystem: true,
};

const groqRow = {
  id: 'p3',
  name: 'groq',
  displayName: 'Groq',
  type: 'openai-compatible',
  apiUrl: 'https://api.groq.com/openai/v1/chat/completions',
  model: 'x',
  apiKey: 'key-groq',
  priority: 2,
  isEnabled: true,
  isSystem: true,
};

const VERCEL_RESPONSE = {
  object: 'list',
  data: [
    {
      id: 'meta-llama/llama-3.3-70b-instruct',
      name: 'Llama 3.3 70B',
      context_window: 131072,
      max_tokens: 32768,
      pricing: { input: '0.00000059', output: '0.00000079' },
      modalities: { input: ['text'], output: ['text'] },
      tags: ['tool-use', 'open-weights'],
      supported_parameters: ['tools', 'temperature'],
    },
    {
      id: 'alibaba/qwen3-vl-instruct',
      name: 'Qwen3 VL',
      context_window: 32768,
      max_tokens: 8192,
      pricing: { input: '0.0000002', output: '0.0000006' },
      modalities: { input: ['text', 'image'], output: ['text'] },
      tags: ['vision', 'tool-use'],
    },
    {
      id: 'vendor/free-model',
      name: 'Free Model',
      context_window: 8192,
      max_tokens: 4096,
      pricing: { input: '0', output: '0' },
      tags: [],
    },
    {
      id: 'bytedance/seedance-v1.0-pro',
      name: 'Seedance',
      type: 'video',
      context_window: 8192,
      max_tokens: 4096,
      pricing: { input: '0', output: '0' },
      modalities: { input: ['text'], output: ['video'] },
      tags: ['video-generation'],
    },
    {
      id: 'alibaba/qwen3-embedding-0.6b',
      name: 'Embedding',
      type: 'embedding',
      context_window: 8192,
      max_tokens: 4096,
      pricing: { input: '0', output: '0' },
      modalities: { input: ['text'], output: ['embedding'] },
      tags: [],
    },
  ],
};

const OPENROUTER_RESPONSE = {
  data: [
    {
      id: 'llama-3.3-70b-versatile',
      name: 'Llama 3.3 70B',
      context_length: 131072,
      pricing: { prompt: '0.00000059', completion: '0.00000079' },
      architecture: { modality: 'text->text', input_modalities: ['text'] },
    },
    {
      id: 'some/paid-model',
      name: 'Paid Model',
      context_length: 200000,
      pricing: { prompt: '0.000015', completion: '0.000075' },
      architecture: { modality: 'text->text', input_modalities: ['text'] },
    },
    {
      id: 'openrouter/auto',
      name: 'Auto',
      context_length: 2000000,
      pricing: { prompt: '0', completion: '0' },
      architecture: { modality: 'text+image+file+audio+video->text+image', input_modalities: ['text'] },
    },
    {
      id: 'openrouter/bodybuilder',
      name: 'Bodybuilder',
      context_length: 128000,
      pricing: { prompt: '0', completion: '0' },
      architecture: { modality: 'text->text', input_modalities: ['text'] },
    },
    {
      id: 'some/image-model',
      name: 'Image Model',
      context_length: 4096,
      pricing: { prompt: '0', completion: '0' },
      architecture: {
        modality: 'text->image',
        input_modalities: ['text'],
        output_modalities: ['image'],
      },
    },
  ],
};

const GROQ_RESPONSE = {
  object: 'list',
  data: [
    {
      id: 'groq/vision-model',
      name: 'Groq Vision Model',
      context_window: 32768,
      input_modalities: ['text', 'image'],
      output_modalities: ['text'],
      pricing: { input: '0.0000002', output: '0.0000006' },
    },
    {
      id: 'whisper-large-v3',
      name: 'Whisper Large V3',
      context_window: 448,
      input_modalities: ['audio'],
      output_modalities: ['transcription'],
      pricing: { input: '0.0000001', output: '0.0000001' },
    },
    {
      id: 'orpheus-v1-english',
      name: 'Orpheus',
      context_window: 4000,
      input_modalities: ['text'],
      output_modalities: ['speech'],
      pricing: { input: '0.0000001', output: '0.0000001' },
    },
  ],
};

function mockFetch() {
  return vi.fn(async (url: string) => {
    if (String(url).includes('ai-gateway.vercel.sh')) {
      return {
        ok: true,
        status: 200,
        json: async () => VERCEL_RESPONSE,
      } as unknown as Response;
    }
    if (String(url).includes('openrouter.ai')) {
      return {
        ok: true,
        status: 200,
        json: async () => OPENROUTER_RESPONSE,
      } as unknown as Response;
    }
    if (String(url).includes('api.groq.com')) {
      return {
        ok: true,
        status: 200,
        json: async () => GROQ_RESPONSE,
      } as unknown as Response;
    }
    return { ok: false, status: 404, json: async () => ({}) } as unknown as Response;
  });
}

beforeEach(() => {
  vi.stubGlobal('fetch', mockFetch());
  vi.mocked(getEnabledProviders).mockResolvedValue([vercelRow, openrouterRow, groqRow] as never);
  prismaMock.gatewayModel.findMany.mockResolvedValue([] as never);
  prismaMock.gatewayModel.count.mockResolvedValue(0 as never);
  prismaMock.gatewayModel.create.mockResolvedValue({} as never);
  prismaMock.gatewayModel.update.mockResolvedValue({} as never);
  prismaMock.gatewayModel.updateMany.mockResolvedValue({ count: 0 } as never);
  prismaMock.$executeRaw.mockResolvedValue(0 as never);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('discoverModels', () => {
  it('collapses the same model from two providers into one entry', async () => {
    const { models } = await discoverModels();

    // The Vercel listing and the OpenRouter listing are the same model.
    const llama = models.filter((m) => m.upstreamSignature === 'llama-3-3-70b');
    expect(llama).toHaveLength(1);
  });

  it('keeps the entry from the higher-priority provider', async () => {
    const { models } = await discoverModels();
    const llama = models.find((m) => m.upstreamSignature === 'llama-3-3-70b');

    // Vercel is priority 0 and is visited first, so it wins.
    expect(llama?.providerName).toBe('vercel');
    expect(llama?.upstreamModel).toBe('meta-llama/llama-3.3-70b-instruct');
  });

  it('publishes under an id we own, not the upstream id', async () => {
    const { models } = await discoverModels();
    const llama = models.find((m) => m.upstreamSignature === 'llama-3-3-70b');

    expect(llama?.slug).toBe('aether-llama-3-3-70b');
    expect(llama?.slug.startsWith('aether-')).toBe(true);
  });

  it('reads the Vercel pricing field, so a metered model is not free', async () => {
    const { models } = await discoverModels();
    const llama = models.find((m) => m.upstreamSignature === 'llama-3-3-70b');

    // Vercel quotes pricing.input / pricing.output, not prompt / completion.
    expect(llama?.inputPricePerMillion).toBe(0.59);
    expect(llama?.outputPricePerMillion).toBe(0.79);
    expect(llama?.isFree).toBe(false);
  });

  it('reads the OpenRouter pricing field too', async () => {
    const { models } = await discoverModels();
    const paid = models.find((m) => m.upstreamSignature === 'paid-model');

    expect(paid?.inputPricePerMillion).toBe(15);
    expect(paid?.outputPricePerMillion).toBe(75);
    expect(paid?.isFree).toBe(false);
  });

  it('reads the context window from either field name', async () => {
    const { models } = await discoverModels();

    // Vercel reports context_window, OpenRouter reports context_length.
    const llama = models.find((m) => m.upstreamSignature === 'llama-3-3-70b');
    const paid = models.find((m) => m.upstreamSignature === 'paid-model');

    expect(llama?.contextWindow).toBe(131072);
    expect(paid?.contextWindow).toBe(200000);
  });

  it('marks a zero-priced model as free', async () => {
    const { models } = await discoverModels();
    const free = models.find((m) => m.upstreamSignature === 'free-model');

    expect(free?.isFree).toBe(true);
  });

  it('detects vision from the modalities the provider reported', async () => {
    const { models } = await discoverModels();
    // The serving suffix is stripped, so the signature drops "-instruct".
    const vision = models.find((m) => m.upstreamSignature === 'qwen3-vl');

    expect(vision?.capabilities).toContain('vision');
    // Vision is a capability, not a tier. A model that can see is still a
    // general purpose model.
    expect(vision?.tier).not.toBe('vision');
  });

  it('detects tool support from the tags the provider reported', async () => {
    const { models } = await discoverModels();
    const llama = models.find((m) => m.upstreamSignature === 'llama-3-3-70b');

    expect(llama?.capabilities).toContain('tools');
  });

  it('never publishes the same slug twice', async () => {
    const { models } = await discoverModels();
    const slugs = models.map((m) => m.slug);

    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it('does not publish a router entry as if it were a model', async () => {
    const { models } = await discoverModels();

    // OpenRouter's own router entries are routers, not models. This gateway
    // does its own routing, so publishing them would be confusing.
    expect(models.find((m) => m.upstreamModel === 'openrouter/auto')).toBeUndefined();
    expect(models.find((m) => m.upstreamModel === 'openrouter/bodybuilder')).toBeUndefined();
  });

  it('never publishes an id that would shadow the auto-selection sentinel', async () => {
    const { models } = await discoverModels();

    // "auto" and "aether-auto" mean automatic model selection to the gateway.
    expect(models.find((m) => m.slug === 'aether-auto')).toBeUndefined();
  });

  it('publishes only models that can answer a chat completion', async () => {
    const { models } = await discoverModels();

    // The gateway serves video, image, embedding, reranking, speech,
    // transcription, evaluation, and realtime models as well. None of them
    // can answer a chat request, and the automatic picker will pick one if
    // it is in the catalogue.
    expect(models.find((m) => m.upstreamModel === 'bytedance/seedance-v1.0-pro')).toBeUndefined();
    expect(models.find((m) => m.upstreamModel === 'alibaba/qwen3-embedding-0.6b')).toBeUndefined();
  });

  it('drops a model whose output is not text, whichever field reported it', async () => {
    const { models } = await discoverModels();

    // OpenRouter describes the output modality rather than a model type.
    expect(models.find((m) => m.upstreamModel === 'some/image-model')).toBeUndefined();

    // Groq reports the modalities at the top level. A speech or transcription
    // model cannot answer a chat request.
    expect(models.find((m) => m.upstreamModel === 'whisper-large-v3')).toBeUndefined();
    expect(models.find((m) => m.upstreamModel === 'orpheus-v1-english')).toBeUndefined();
  });

  it('detects vision from a top-level input modality', async () => {
    const { models } = await discoverModels();
    const vision = models.find((m) => m.upstreamModel === 'groq/vision-model');

    expect(vision?.capabilities).toContain('vision');
  });
});

describe('syncCatalog', () => {
  it('writes the whole catalogue in one statement', async () => {
    const result = await syncCatalog();

    expect(result.added).toBeGreaterThan(0);

    // A row at a time over a pooled connection took minutes for a catalogue
    // this size, which is long enough for the request to time out.
    expect(prismaMock.$executeRaw).toHaveBeenCalledTimes(1);
  });

  it('counts a model it already published as updated, not added', async () => {
    prismaMock.gatewayModel.findMany.mockResolvedValue([
      { id: 'existing', slug: 'aether-llama-3-3-70b', upstreamModel: 'meta-llama/llama-3.3-70b-instruct' },
    ] as never);

    const result = await syncCatalog();

    // The one it already had is updated. The others are new.
    expect(result.updated).toBe(1);
    expect(result.added).toBe(4);
  });

  it('disables a published model whose upstream listing is gone', async () => {
    // The provider answered, so its catalogue is authoritative and a model it
    // no longer lists really has gone.
    prismaMock.gatewayModel.findMany.mockResolvedValue([
      { id: 'stale', slug: 'aether-removed-model', upstreamModel: 'vendor/removed-model', providerId: 'p1' },
    ] as never);

    // The real count comes back from the database, so the mock reports the
    // number of rows the query targeted.
    prismaMock.gatewayModel.updateMany.mockImplementation(async (args: unknown) => {
      const where = (args as { where: { id: { in: string[] } } }).where;
      return { count: where.id.in.length } as never;
    });

    const result = await syncCatalog();

    expect(result.disabled).toBe(1);
    expect(prismaMock.gatewayModel.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: { in: ['stale'] } },
        data: { isEnabled: false, isAutoSelectable: false },
      })
    );
  });

  it('leaves a model alone when its provider could not be reached', async () => {
    // A provider that fails to answer is not evidence that its models are
    // gone. Treating a network blip as a withdrawal emptied the catalogue
    // once, and took hundreds of models out of rotation with it.
    prismaMock.gatewayModel.findMany.mockResolvedValue([
      { id: 'kept', slug: 'aether-kept-model', upstreamModel: 'vendor/kept-model', providerId: 'unreachable' },
    ] as never);

    prismaMock.gatewayModel.updateMany.mockImplementation(async (args: unknown) => {
      const where = (args as { where: { id: { in: string[] } } }).where;
      return { count: where.id.in.length } as never;
    });

    const result = await syncCatalog();

    expect(result.disabled).toBe(0);
    expect(prismaMock.gatewayModel.updateMany).not.toHaveBeenCalled();
  });

  it('does not disable anything when every published model is still live', async () => {
    prismaMock.gatewayModel.findMany.mockResolvedValue([
      { id: 'live', slug: 'aether-llama-3-3-70b', upstreamModel: 'meta-llama/llama-3.3-70b-instruct', providerId: 'p1' },
    ] as never);

    const result = await syncCatalog();

    expect(result.disabled).toBe(0);
    expect(prismaMock.gatewayModel.updateMany).not.toHaveBeenCalled();
  });
});
