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
  gatewayOffering: {
    findMany: vi.fn(),
    deleteMany: vi.fn(),
    updateMany: vi.fn(),
  },
  $executeRaw: vi.fn(),
}));

vi.mock('@/lib/db/prisma', () => ({
  prisma: prismaMock,
}));

// Only the provider list is faked. The URL helpers are the real ones,
// because how a provider's endpoints are derived is part of what these
// tests check.
vi.mock('@/lib/gateway/providers', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/gateway/providers')>();
  return {
    ...actual,
    getEnabledProviders: vi.fn(),
  };
});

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

/**
 * A provider configured the way the admin form configures one: with the base
 * URL, ending at the version, and nothing else.
 */
const xkiroRow = {
  id: 'p4',
  name: 'xkiro',
  displayName: 'xKiro',
  type: 'openai-compatible',
  apiUrl: 'https://api.xkiro.com/v1',
  model: 'x',
  apiKey: 'key-xkiro',
  priority: 1,
  isEnabled: true,
  isSystem: false,
};

/**
 * A provider that lists another company's model under its own name.
 *
 * Its "owned_by" field says who serves the model, which is the supplier, not
 * the maker.
 */
const cerebrasRow = {
  id: 'p5',
  name: 'cerebras',
  displayName: 'Cerebras',
  type: 'openai-compatible',
  apiUrl: 'https://api.cerebras.ai/v1',
  model: 'x',
  apiKey: 'key-cerebras',
  priority: 3,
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

/**
 * A provider that quotes its prices per million tokens, says so in a unit
 * field, and reports its capabilities as an object of booleans rather than
 * as a list of tags.
 *
 * The shape is worth pinning because reading it the other way round turns a
 * model that costs 75 cents a million into one that costs 750,000 a million.
 */
const XKIRO_RESPONSE = {
  object: 'list',
  data: [
    {
      id: 'google/gemini-3.6-flash',
      object: 'model',
      type: 'model',
      display_name: 'Gemini 3.6 Flash',
      created: 1,
      owned_by: 'google',
      modality: 'chat',
      access_tier: 'paid',
      pricing: {
        currency: 'USD',
        unit: 'per_1m_tokens',
        input: 0.75,
        output: 3.75,
      },
      capabilities: { vision: true, tools: true, reasoning: true },
      context_length: 1000000,
      max_output_tokens: 65536,
    },
    {
      id: 'mistralai/ministral-14b',
      object: 'model',
      type: 'model',
      display_name: 'Ministral 3 14B',
      created: 1,
      owned_by: 'mistral',
      modality: 'chat',
      access_tier: 'free',
      pricing: { currency: 'USD', unit: 'per_1m_tokens', input: 0, output: 0 },
      capabilities: { vision: true, tools: true, reasoning: false },
      context_length: 256000,
      max_output_tokens: 8192,
    },
  ],
};

/**
 * A provider that lists another company's model under its own name.
 *
 * The id has no vendor prefix and the "owned_by" field names the provider.
 * Publishing that as the maker would tell a user which supplier serves the
 * model.
 */
const CEREBRAS_RESPONSE = {
  object: 'list',
  data: [
    {
      id: 'qwen-3.8-27b',
      object: 'model',
      type: 'model',
      display_name: 'Qwen 3.8 27b',
      owned_by: 'Cerebras',
      modality: 'chat',
      access_tier: 'paid',
      pricing: { currency: 'USD', unit: 'per_1m_tokens', input: 0.29, output: 0.59 },
      capabilities: { vision: false, tools: true, reasoning: false },
      context_length: 262144,
      max_output_tokens: 16384,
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
    if (String(url).includes('api.xkiro.com')) {
      return {
        ok: true,
        status: 200,
        json: async () => XKIRO_RESPONSE,
      } as unknown as Response;
    }
    if (String(url).includes('api.cerebras.ai')) {
      return {
        ok: true,
        status: 200,
        json: async () => CEREBRAS_RESPONSE,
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
  // No provider has been switched off.
  prismaMock.provider.findMany.mockResolvedValue([] as never);
  prismaMock.gatewayOffering.findMany.mockResolvedValue([] as never);
  prismaMock.gatewayOffering.deleteMany.mockResolvedValue({ count: 0 } as never);
  prismaMock.gatewayOffering.updateMany.mockResolvedValue({ count: 0 } as never);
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

  it('publishes the image, audio and video models with their kind', async () => {
    const { models } = await discoverModels();

    // The gateway serves more than chat. The image, speech and video models
    // are published too, each with the kind that decides which endpoint can
    // call it.
    const video = models.find((m) => m.upstreamModel === 'bytedance/seedance-v1.0-pro');
    const image = models.find((m) => m.upstreamModel === 'some/image-model');
    const speech = models.find((m) => m.upstreamModel === 'orpheus-v1-english');
    const transcription = models.find((m) => m.upstreamModel === 'whisper-large-v3');

    expect(video?.kind).toBe('video');
    expect(image?.kind).toBe('image');
    expect(speech?.kind).toBe('audio');
    expect(speech?.capabilities).toContain('speech');
    expect(transcription?.kind).toBe('audio');
    expect(transcription?.capabilities).toContain('transcription');
  });

  it('keeps the kinds that cannot be called out of the catalogue', async () => {
    const { models } = await discoverModels();

    // Reranking and evaluation are not something a caller can reach with a
    // request, so they would only be a listing that leads nowhere.
    expect(models.find((m) => m.upstreamModel === 'alibaba/qwen3-embedding-0.6b')).toBeUndefined();
  });

  it('marks a chat model as chat whatever field reported it', async () => {
    const { models } = await discoverModels();
    const llama = models.find((m) => m.upstreamSignature === 'llama-3-3-70b');

    expect(llama?.kind).toBe('chat');
    expect(llama?.capabilities).toContain('chat');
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

    // The one it already had is updated. The others are new. The fixture
    // carries chat, image, audio and video models, and every kind is
    // published, so the count is what the listing holds rather than what can
    // answer a chat request.
    expect(result.updated).toBe(1);
    expect(result.added).toBe(8);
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

describe('a provider configured with a base URL', () => {
  beforeEach(() => {
    vi.mocked(getEnabledProviders).mockResolvedValue([xkiroRow] as never);
  });

  it('finds the models endpoint from the base URL alone', async () => {
    const { models } = await discoverModels();

    // The operator gives "https://api.xkiro.com/v1" because that is what the
    // provider's documentation shows. The models endpoint is built from it.
    expect(models).toHaveLength(2);
    expect(vi.mocked(fetch).mock.calls[0][0]).toBe('https://api.xkiro.com/v1/models');
  });

  it('reads a price quoted per million tokens as a per-million figure', async () => {
    const { models } = await discoverModels();
    const gemini = models.find((m) => m.upstreamSignature === 'gemini-3-6-flash');

    // The provider quotes 0.75 per million and says so in the unit field.
    // Reading it as a per-token price would make it 750,000 per million.
    expect(gemini?.inputPricePerMillion).toBe(0.75);
    expect(gemini?.outputPricePerMillion).toBe(3.75);
    expect(gemini?.isFree).toBe(false);
  });

  it('reads the capabilities the provider reported as an object', async () => {
    const { models } = await discoverModels();
    const gemini = models.find((m) => m.upstreamSignature === 'gemini-3-6-flash');
    const ministral = models.find((m) => m.upstreamSignature === 'ministral-14b');

    expect(gemini?.capabilities).toContain('vision');
    expect(gemini?.capabilities).toContain('tools');
    expect(gemini?.capabilities).toContain('reasoning');
    expect(ministral?.capabilities).not.toContain('reasoning');
  });

  it('takes the model kind from the modality rather than the type', async () => {
    const { models } = await discoverModels();

    // The provider says "type": "model" and "modality": "chat". Neither the
    // OpenAI type nor the output modality would have identified these.
    expect(models).toHaveLength(2);
  });

  it('takes the display name and the maker from the provider', async () => {
    const { models } = await discoverModels();
    const gemini = models.find((m) => m.upstreamSignature === 'gemini-3-6-flash');

    expect(gemini?.displayName).toBe('Gemini 3.6 Flash');
    expect(gemini?.vendor).toBe('Google');
  });

  it('marks a model the provider calls free as free', async () => {
    const { models } = await discoverModels();
    const ministral = models.find((m) => m.upstreamSignature === 'ministral-14b');

    expect(ministral?.isFree).toBe(true);
  });

  it('reads the output limit from the field the provider used', async () => {
    const { models } = await discoverModels();
    const gemini = models.find((m) => m.upstreamSignature === 'gemini-3-6-flash');

    expect(gemini?.maxOutputTokens).toBe(65536);
    expect(gemini?.contextWindow).toBe(1000000);
  });

  it('reports how many models it lists and how many it serves', async () => {
    const { perProvider } = await discoverModels();

    // The breakdown is what answers "why is my new provider serving
    // nothing", which the totals alone do not.
    expect(perProvider).toEqual([
      { name: 'xkiro', listed: 2, serving: 2, reachable: true },
    ]);
  });
});

describe('a provider that lists a model under its own name', () => {
  beforeEach(() => {
    vi.mocked(getEnabledProviders).mockResolvedValue([cerebrasRow] as never);
  });

  it('does not publish the supplier as the maker of the model', async () => {
    const { models } = await discoverModels();
    const qwen = models.find((m) => m.upstreamSignature === 'qwen-3-8-27b');

    // The provider's own field says "Cerebras". That is who serves the
    // model, and the catalogue must not say so. The maker is Alibaba.
    expect(qwen?.vendor).toBe('Alibaba');
    expect(qwen?.vendor).not.toBe('Cerebras');
  });

  it('still names the family', async () => {
    const { models } = await discoverModels();
    const qwen = models.find((m) => m.upstreamSignature === 'qwen-3-8-27b');

    expect(qwen?.group).toBe('Qwen');
  });
});

describe('a provider that fails to answer', () => {
  it('is asked once, and its models are left alone', async () => {
    // The first request fails and the second would have succeeded. Before,
    // the second request was what decided the provider had answered, so one
    // blip emptied that provider's part of the catalogue and every model on
    // it came back as "unknown model" until the next sync.
    let vercelCalls = 0;
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes('ai-gateway.vercel.sh')) {
        vercelCalls += 1;
        if (vercelCalls === 1) {
          return { ok: false, status: 503, json: async () => ({}) } as unknown as Response;
        }
        return {
          ok: true,
          status: 200,
          json: async () => VERCEL_RESPONSE,
        } as unknown as Response;
      }
      return { ok: false, status: 503, json: async () => ({}) } as unknown as Response;
    });
    vi.stubGlobal('fetch', fetchMock);

    prismaMock.gatewayModel.findMany.mockResolvedValue([
      { id: 'kept', slug: 'aether-llama-3-3-70b', upstreamModel: 'meta-llama/llama-3.3-70b-instruct', providerId: 'p1' },
    ] as never);
    prismaMock.gatewayModel.updateMany.mockImplementation(async (args: unknown) => {
      const where = (args as { where: { id: { in: string[] } } }).where;
      return { count: where.id.in.length } as never;
    });

    const result = await syncCatalog();

    // The provider did not answer, so its models are not treated as gone.
    expect(result.disabled).toBe(0);
    expect(prismaMock.gatewayModel.updateMany).not.toHaveBeenCalled();

    // And it is asked once. A second request to find out whether it
    // answered is what turned a blip into an empty catalogue.
    expect(vercelCalls).toBe(1);
  });

  it('is reported as unreachable rather than as serving no models', async () => {
    let vercelCalls = 0;
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes('ai-gateway.vercel.sh')) {
        vercelCalls += 1;
        if (vercelCalls === 1) {
          return { ok: false, status: 503, json: async () => ({}) } as unknown as Response;
        }
        return {
          ok: true,
          status: 200,
          json: async () => VERCEL_RESPONSE,
        } as unknown as Response;
      }
      return { ok: false, status: 503, json: async () => ({}) } as unknown as Response;
    });
    vi.stubGlobal('fetch', fetchMock);

    const { perProvider } = await discoverModels();
    const vercel = perProvider.find((p) => p.name === 'vercel');

    // The provider listed nothing because the request failed, not because it
    // serves nothing. The operator needs to tell those apart.
    expect(vercel?.reachable).toBe(false);
    expect(vercel?.listed).toBe(0);
  });

  it('handles models with object tags array and custom pricing without throwing a.toLowerCase error', async () => {
    const pollinationsResponse = {
      object: 'list',
      data: [
        {
          id: 'openai/gpt-5.4-nano',
          object: 'model',
          created: 1759795200,
          owned_by: 'OpenAI',
          tags: [{ name: 'text' }, { name: 'vision' }],
          pricing: {
            currency: 'pollen',
            promptTextTokens: '0.00000015',
            completionTextTokens: '0.0000009375',
          },
          tools: true,
          reasoning: true,
          capabilities: ['tool_calling', 'reasoning'],
          supported_parameters: ['max_tokens', 'stream'],
        },
      ],
    };

    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes('gen.pollinations.ai') || String(url).includes('pollinations')) {
        return {
          ok: true,
          status: 200,
          json: async () => pollinationsResponse,
        } as unknown as Response;
      }
      return { ok: false, status: 503, json: async () => ({}) } as unknown as Response;
    });
    vi.stubGlobal('fetch', fetchMock);

    vi.mocked(getEnabledProviders).mockResolvedValue([
      {
        id: 'pollinations-id',
        name: 'pollinations',
        displayName: 'Pollinations AI',
        apiUrl: 'https://gen.pollinations.ai/v1',
        model: 'openai/gpt-5.4-nano',
        apiKey: null,
        isEnabled: true,
        priority: 10,
        type: 'openai-compatible',
      },
    ] as never);

    const result = await discoverModels();
    expect(result.models.length).toBeGreaterThan(0);
    const nano = result.models.find((m) => m.upstreamModel === 'openai/gpt-5.4-nano');
    expect(nano).toBeDefined();
    expect(nano?.capabilities).toContain('vision');
    expect(nano?.capabilities).toContain('reasoning');
    expect(nano?.inputPricePerMillion).toBe(0.15);
    expect(nano?.outputPricePerMillion).toBe(0.9375);
  });
});
