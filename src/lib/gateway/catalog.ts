import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import { ProviderRecord, getEnabledProviders } from './providers';

/**
 * The model catalogue.
 *
 * Two things happen here that the old hardcoded provider list could not do.
 *
 * 1. Live discovery. We ask each provider what models it currently serves
 *    (`GET /v1/models` on Vercel AI Gateway and OpenRouter) rather than
 *    shipping a list that goes stale the week it is written.
 *
 * 2. Deduplication. Vercel and OpenRouter both serve the same underlying
 *    models under different names. A user should see one entry for
 *    "Llama 3.3 70B", not three. We collapse on a canonical signature and keep
 *    the entry from the highest-priority provider, so the catalogue stays
 *    honest about which backend actually serves a model.
 *
 * Every surviving model is published under an id we own (`aether-…`) rather
 * than the upstream id. That means we can re-point `aether-swift` at a
 * different upstream later without breaking anyone's code.
 */

/**
 * A model as reported by a provider's `/v1/models` endpoint.
 *
 * The two providers we read do not agree on field names, so the interface
 * carries both shapes and the readers below pick whichever is present:
 *
 *   Vercel AI Gateway: context_window, max_tokens, pricing.{input,output},
 *                      modalities.{input,output}, tags[], supported_parameters[]
 *   OpenRouter:        context_length, pricing.{prompt,completion},
 *                      architecture.{modality,input_modalities}
 */
export interface LiveModel {
  id: string;
  name?: string;
  description?: string;
  context_length?: number;
  context_window?: number;
  max_tokens?: number;
  pricing?: {
    prompt?: string;
    completion?: string;
    input?: string;
    output?: string;
  };
  architecture?: { modality?: string; input_modalities?: string[]; output_modalities?: string[] };
  /** Groq reports the modalities at the top level rather than under architecture. */
  input_modalities?: string[];
  output_modalities?: string[];
  modalities?: { input?: string[]; output?: string[] };
  tags?: string[];
  supported_parameters?: string[];
  top_provider?: { context_length?: number };
  type?: string;
}

export interface DiscoveredModel {
  /** The id we publish. */
  slug: string;
  displayName: string;
  description: string | null;
  providerId: string;
  providerName: string;
  upstreamModel: string;
  upstreamSignature: string;
  /** Who makes the model. Public, and not the gateway's backend. */
  vendor: string;
  /** The model family, used to group the catalogue. */
  group: string;
  contextWindow: number;
  maxOutputTokens: number;
  inputPricePerMillion: number;
  outputPricePerMillion: number;
  isFree: boolean;
  /** Eligible for the gateway's automatic model selection. */
  isAutoSelectable: boolean;
  tier: string;
  capabilities: string[];
  sortOrder: number;
}

/**
 * Normalises a model id into a signature that is stable across providers.
 *
 * "meta-llama/llama-3.3-70b-instruct" and "llama-3.3-70b-versatile" both reduce
 * to "llama-3-3-70b", so the catalogue lists one model rather than two.
 */
export function canonicalSignature(rawId: string): string {
  let id = (rawId || '').toLowerCase().trim();
  if (!id) return '';

  // Drop the vendor routing prefix ("meta-llama/", "openai/", "anthropic/").
  id = id.replace(/^[^/]+\//, '');

  // Drop price and release tags: ":free", ":nitro", ":online", ":beta".
  id = id.replace(/:(free|paid|nitro|online|beta|extended|thinking)$/i, '');

  // Drop trailing build dates: "-2025-01-01", "-20250101", "_v2_2024".
  id = id.replace(/[-_.]?\d{4}[-_]\d{2}[-_]\d{2}$/, '');
  id = id.replace(/[-_.]?\d{8}$/, '');

  // "claude-3.5-sonnet" and "claude-3-5-sonnet" are the same model.
  id = id.replace(/\.(\d+)/g, '-$1');

  // Suffixes that describe a serving variant rather than a different model.
  const variantSuffixes = [
    '-instruct',
    '-versatile',
    '-chat',
    '-it',
    '-preview',
    '-latest',
    '-exp',
    '-high',
    '-low',
    '-thinking',
  ];
  for (const suffix of variantSuffixes) {
    if (id.endsWith(suffix)) {
      id = id.slice(0, -suffix.length);
      break;
    }
  }

  return id.replace(/[-_]+/g, '-').replace(/^-|-$/g, '');
}

/**
 * Builds the id we publish for a model.
 *
 * "meta-llama/llama-3.3-70b-instruct" becomes "aether-llama-3-3-70b". The
 * prefix keeps our namespace separate from every upstream namespace, so a
 * caller can never confuse one of our ids with a provider's.
 *
 * Long names are truncated, but a short hash of the full signature is
 * appended first. Without that, two long model names that share a prefix
 * would be truncated to the same published id.
 */
export function buildOurSlug(rawId: string): string {
  const signature = canonicalSignature(rawId);
  if (!signature) return 'aether-model';

  const prefix = 'aether-';
  const maxLength = 64;

  if (prefix.length + signature.length <= maxLength) {
    return `${prefix}${signature}`;
  }

  const keep = maxLength - prefix.length - 9; // room for the hash separator
  const truncated = signature.slice(0, keep).replace(/-+$/, '');

  let hash = 0;
  for (let i = 0; i < signature.length; i++) {
    hash = (hash * 31 + signature.charCodeAt(i)) >>> 0;
  }

  return `${prefix}${truncated}-${hash.toString(36).slice(0, 8)}`;
}

/** Acronyms and product names that should not be title-cased blindly. */
const KEEP_UPPERCASE = new Set([
  'ai', 'llm', 'gpt', 'ocr', 'tts', 'stt', 'vl', 'moe', 'api', 'sdk', 'cpu', 'gpu',
  'k2', 'k3', 'r1', 'r2', 'o1', 'o3', 'o4', 'm1', 'm2', 'm3', 'v2', 'v3', 'v4',
  'us', 'eu', 'pdf', 'url', 'sql', 'html', 'css', 'xml', 'json', 'utf',
]);

/**
 * A readable title derived from the canonical id.
 *
 * The provider's own name is not used, because the two providers format
 * theirs differently and the catalogue would end up with two styles. Deriving
 * the title from the canonical signature keeps it consistent, and the
 * signature is already the deduplication key, so one model has one name no
 * matter which provider won the race.
 *
 * Version runs are rejoined with dots, so "llama-3-3-70b" reads as
 * "Llama 3.3 70b" rather than "Llama 3 3 70b".
 */
export function humanizeModelName(rawId: string): string {
  const signature = canonicalSignature(rawId);
  if (!signature) return 'Model';

  const segments = signature.split(/[-_]/).filter(Boolean);
  const words: string[] = [];

  let index = 0;
  while (index < segments.length) {
    // Collect a run of purely numeric segments.
    let end = index;
    while (end < segments.length && /^\d+$/.test(segments[end])) end += 1;
    const runLength = end - index;

    if (runLength >= 2) {
      words.push(segments.slice(index, end).join('.'));
      index = end;
      continue;
    }

    if (runLength === 1 && words.length > 0 && /\d$/.test(words[words.length - 1])) {
      // "qwen3" followed by "5" is one version, not two words.
      words[words.length - 1] = `${words[words.length - 1]}.${segments[index]}`;
      index = end;
      continue;
    }

    words.push(titleCase(segments[index]));
    // A non-numeric segment leaves `end` where `index` was, so the index has
    // to move by one explicitly or the loop never ends.
    index += 1;
  }

  return words.join(' ');
}

/** Title cases a word, keeping short all-caps names and acronyms as they are. */
function titleCase(part: string): string {
  if (!part) return '';
  if (/^\d/.test(part)) return part;
  if (KEEP_UPPERCASE.has(part.toLowerCase())) return part.toUpperCase();
  if (part.length <= 3 && part === part.toUpperCase()) return part.toUpperCase();
  if (part.length <= 2) return part;
  // Preserve internal capitals the provider used, e.g. "Mistral" or "Qwen3".
  if (/[A-Z]/.test(part.slice(1))) return part;
  return part.charAt(0).toUpperCase() + part.slice(1);
}

/**
 * Whether a model can answer a chat completion.
 *
 * The Vercel AI Gateway serves nine kinds of model, and only one of them is
 * a language model. The rest are video generation, image generation,
 * embedding, reranking, speech, transcription, evaluation, and realtime voice.
 * A catalogue that lists them all is not a list of models a chat request can
 * be sent to, and the automatic picker will happily choose one: a text to
 * video model was picked for a chat request before this filter existed.
 *
 * Vercel states the kind of model outright in `type`. OpenRouter describes
 * the output modality instead.
 */
function isChatModel(model: LiveModel): boolean {
  if (model.type) return model.type === 'language';

  // The output modality is the signal. Vercel puts it in `modalities`, and
  // OpenRouter and Groq report it as a list of strings.
  const output =
    model.output_modalities ||
    model.architecture?.output_modalities ||
    (model.modalities?.output?.length ? model.modalities.output : undefined);

  if (output?.length) return output.includes('text');

  // Nothing to go on. Keep it, and let the tier and capability detection
  // decide what it is.
  return true;
}

/**
 * Reads a provider's price per token into a per-million figure.
 *
 * Provider APIs quote strings like "0.00000012" (dollars per token). Anything
 * unparseable is treated as free rather than as a cost we silently charge.
 */
function pricePerMillion(value: string | undefined): number {
  if (!value) return 0;
  const parsed = Number.parseFloat(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return 0;
  return Number((parsed * 1_000_000).toFixed(4));
}

/** The input price per million tokens, whichever field the provider used. */
function inputPrice(model: LiveModel): number {
  return pricePerMillion(model.pricing?.prompt ?? model.pricing?.input);
}

/** The output price per million tokens, whichever field the provider used. */
function outputPrice(model: LiveModel): number {
  return pricePerMillion(model.pricing?.completion ?? model.pricing?.output);
}

/** The context window, whichever field the provider used. */
function contextWindow(model: LiveModel): number {
  return (
    model.context_length ||
    model.context_window ||
    model.top_provider?.context_length ||
    128000
  );
}

/**
 * Infers capability tags.
 *
 * The providers publish structured metadata for this, and it is far more
 * reliable than guessing from the model name. Vercel lists a `tags` array
 * ("reasoning", "tool-use", "vision") and a `modalities` object. OpenRouter
 * describes the same thing in `architecture`. When neither is present the
 * function falls back to matching the id, which is worse but better than
 * claiming a model can do something it cannot.
 */
function inferCapabilities(model: LiveModel): string[] {
  const caps = new Set<string>(['chat']);

  const tags = (model.tags || []).map((t) => t.toLowerCase());
  const modalities = [
    ...(model.modalities?.input || []),
    ...(model.input_modalities || []),
    ...(model.architecture?.input_modalities || []),
  ].map((m) => m.toLowerCase());
  const parameters = (model.supported_parameters || []).map((p) => p.toLowerCase());

  if (tags.includes('vision') || modalities.includes('image') || modalities.includes('video')) {
    caps.add('vision');
  }
  if (tags.includes('reasoning') || parameters.includes('reasoning') || parameters.includes('include_reasoning')) {
    caps.add('reasoning');
  }
  if (tags.includes('tool-use') || parameters.includes('tools') || parameters.includes('tool_choice')) {
    caps.add('tools');
  }

  // Fall back to the id when the provider published no metadata at all.
  if (tags.length === 0 && modalities.length === 0 && parameters.length === 0) {
    const haystack = `${model.id} ${model.name || ''} ${model.architecture?.modality || ''}`.toLowerCase();
    if (/vision|image|[-_]vl|llava|pixtral|gemma-3|gpt-4o/.test(haystack)) caps.add('vision');
    if (/thinking|reason|(^|[-_])o[13]([-_]|$)|deepseek-r/.test(haystack)) caps.add('reasoning');
    if (/gpt-4|claude|tool|function/.test(haystack)) caps.add('tools');
  }

  return [...caps];
}

/**
 * Vendor and family names, for the catalogue filters.
 *
 * These are the model's own maker and its family, not the gateway's backend.
 * Llama is Meta's whichever backend serves it, and a user looking at a model
 * wants to know that.
 */
const VENDOR_NAMES: Record<string, string> = {
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  google: 'Google',
  'google-deepmind': 'DeepMind',
  meta: 'Meta',
  'meta-llama': 'Meta',
  deepseek: 'DeepSeek',
  qwen: 'Qwen',
  'qwen-agent': 'Qwen',
  zhipuai: 'Zhipu',
  'z-ai': 'Z.ai',
  zai: 'Z.ai',
  mistralai: 'Mistral',
  'mistral-ai': 'Mistral',
  cohere: 'Cohere',
  xai: 'xAI',
  'x-ai': 'xAI',
  nvidia: 'NVIDIA',
  microsoft: 'Microsoft',
  ibm: 'IBM',
  'ibm-granite': 'IBM',
  allenai: 'Alibaba',
  'inclusionai': 'InclusionAI',
  'nvidia-nim': 'NVIDIA',
  moonshotai: 'Moonshot',
  minimax: 'MiniMax',
  'minimax-ai': 'MiniMax',
  bytedance: 'ByteDance',
  'bytedance-seed': 'ByteDance',
  'baidu': 'Baidu',
  tencent: 'Tencent',
  'tencent-hunyuan': 'Tencent',
  'nomic-ai': 'Nomic',
  ai21: 'AI21',
  '01-ai': '01.AI',
  'a16z-infra': 'Inflection',
  mistral: 'Mistral',
  nousresearch: 'Nous',
  'nous-research': 'Nous',
  'a11y-labs': 'A11y Labs',
  arcee: 'Arcee',
  'arcee-ai': 'Arcee',
  'inclusion-ai': 'InclusionAI',
  'pythia-ai': 'Pythia',
  teknium: 'Nous',
  'cognitivecomputations': 'Cognitive Computations',
  'nebius': 'Nebius',
  'sambanova': 'SambaNova',
  'sarvamai': 'Sarvam',
  'stepfun-ai': 'StepFun',
  'opengvlab': 'OpenGVLab',
  'liquidai': 'Liquid AI',
  'kwaivgi': 'Kwaivgi',
  'kwai-klein': 'Kwaivgi',
  'rednote': 'Rednote',
  'shapes': 'Shapes',
  'venice-ai': 'Venice',
  'tngtech': 'TNG',
  'gretelai': 'Gretel',
  'inceptai': 'Incept AI',
  'fuseai': 'Fuse AI',
  'writer': 'Writer',
};

/** Families whose display name is not simply the title cased id. */
const FAMILY_NAMES: Record<string, string> = {
  gpt: 'GPT',
  glm: 'GLM',
  qwen: 'Qwen',
  qwq: 'QwQ',
  kimi: 'Kimi',
  minimax: 'MiniMax',
  llama: 'Llama',
  claude: 'Claude',
  gemini: 'Gemini',
  gemma: 'Gemma',
  deepseek: 'DeepSeek',
  mistral: 'Mistral',
  mixtral: 'Mixtral',
  command: 'Command',
  phi: 'Phi',
  nemotron: 'Nemotron',
  granitemo: 'Granite',
  olmo: 'OLMo',
  internlm: 'InternLM',
  hermes: 'Hermes',
  nous: 'Nous',
  exaone: 'EXAONE',
  starcoder: 'StarCoder',
  codestral: 'Codestral',
  devstral: 'Devstral',
  magistral: 'Magistral',
  ministral: 'Ministral',
  nemo: 'NeMo',
  sonar: 'Sonar',
  r1: 'R1',
  o1: 'o1',
  o3: 'o3',
  hf: 'Hugging Face',
};

/**
 * Works out who makes a model and which family it belongs to, from its id.
 *
 * The id looks like "meta-llama/llama-3.3-70b-instruct" at one provider and
 * "llama-3.3-70b-versatile" at another, so the vendor is taken from the
 * prefix when there is one and the family from the model name.
 */
export function deriveVendorAndGroup(upstreamModel: string): {
  vendor: string;
  group: string;
} {
  const id = (upstreamModel || '').toLowerCase();
  const slash = id.indexOf('/');
  const rawVendor = slash > 0 ? id.slice(0, slash) : '';
  const modelPart = slash > 0 ? id.slice(slash + 1) : id;

  const vendor =
    VENDOR_NAMES[rawVendor] || (rawVendor ? titleCase(rawVendor.replace(/-/g, ' ')) : 'Unknown');

  // The family is the leading alphabetic run of the model name, so
  // "llama-3.3-70b" is Llama and "gpt-4o" is GPT.
  const head = modelPart.split(/[-_.]/).find((part) => /^[a-z]/.test(part)) || '';
  const key = head.replace(/\d+$/, '');
  const group = FAMILY_NAMES[key] || titleCase(key) || 'Other';

  return { vendor, group };
}

/**
 * The backends the gateway routes to.
 *
 * Used to scrub them out of the upstream model descriptions. A description
 * that says "runs on OpenRouter" or links to openrouter.ai tells a user which
 * backend serves a model, and telling them is telling a competitor where to
 * buy. The model's own maker is public knowledge and stays.
 */
const BACKEND_NAMES = [
  'Vercel AI Gateway',
  'OpenRouter',
  'Groq',
  'Cerebras',
  'Cloudflare Workers AI',
];

/**
 * Cleans an upstream model description.
 *
 * Two things come out of it. Markdown links become their text, because a link
 * to the provider's own site is a pointer to a supplier. And the names of our
 * backends are removed, because a description that names one gives away the
 * routing.
 */
export function cleanDescription(description: string | undefined): string | null {
  if (!description) return null;

  let text = description
    // [label](https://example.com/thing) becomes "label".
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    // Bare URLs on their own.
    .replace(/https?:\/\/\S+/g, '')
    // Collapse the whitespace the removals left behind.
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([.,;:!?])/g, '$1')
    .trim();

  for (const backend of BACKEND_NAMES) {
    // A whole word, so "Groq" goes but "GroqCloud" and "groq-like" stay.
    const pattern = new RegExp(`\\b${backend.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi');
    text = text.replace(pattern, 'the provider');
  }

  text = text.replace(/[ \t]{2,}/g, ' ').replace(/\s+([.,;:!?])/g, '$1').trim();

  return text.length > 0 ? text : null;
}

/**
 * Assigns a speed/quality tier.
 *
 * The tier is about speed and quality and nothing else. It is what the
 * automatic picker uses to decide what to reach for by default, so it has to
 * mean one thing.
 *
 * Vision and reasoning are capabilities, not tiers. Most current models
 * accept an image as well as text, and many can reason, so putting them in
 * their own tiers both mislabelled them and stopped the picker choosing them
 * for ordinary work. The capability tags record what a model can do, and
 * the picker reads those tags when a request asks for them.
 */
export function inferTier(model: LiveModel, input: number, output: number): string {
  const id = (model.id || '').toLowerCase();
  const free = input === 0 && output === 0;

  const small = /mini|flash|small|haiku|8b|7b|3b|lite|nano|tiny/.test(id);
  const large = /max|ultra|opus|70b|405b|120b|235b|sonnet/.test(id);

  if (large && !free && input >= 1) return 'quality';
  if (small || free) return 'fast';
  return 'balanced';
}

const TIER_ORDER: Record<string, number> = {
  fast: 0,
  balanced: 1,
  quality: 2,
  vision: 3,
  reasoning: 4,
};

/**
 * Fetches the live model list for one provider.
 *
 * The endpoints are OpenAI-shaped: `GET {base}/models` returning
 * `{ data: [...] }`. Vercel AI Gateway and OpenRouter both answer to that.
 */
export async function fetchLiveModels(row: ProviderRecord): Promise<LiveModel[]> {
  if (!row.apiKey) return [];

  const endpoint = modelsEndpointFor(row);
  if (!endpoint) return [];

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch(endpoint, {
      headers: {
        Authorization: `Bearer ${row.apiKey}`,
        'Content-Type': 'application/json',
      },
      signal: controller.signal,
      cache: 'no-store',
    });

    if (!res.ok) return [];

    const json = (await res.json()) as { data?: LiveModel[]; models?: LiveModel[] };
    const list = json.data || json.models || [];
    return Array.isArray(list) ? list : [];
  } catch {
    // A provider that cannot be reached contributes no models. The catalogue
    // still works for every other provider.
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

/** Derives the models endpoint from the provider's chat endpoint. */
function modelsEndpointFor(row: ProviderRecord): string | null {
  const url = row.apiUrl || '';

  if (row.name === 'vercel' || url.includes('ai-gateway.vercel.sh')) {
    return 'https://ai-gateway.vercel.sh/v1/models';
  }
  if (url.includes('/chat/completions')) {
    return url.replace('/chat/completions', '/models');
  }
  if (url.includes('/ai/run')) {
    return null; // Cloudflare's Workers AI has no OpenAI-shaped model list.
  }
  return null;
}

/**
 * Whether a provider's models endpoint can be reached.
 *
 * A provider that serves no models and a provider that could not be reached
 * both come back as an empty list. The difference matters, because one of them
 * means the catalogue should shrink and the other means the request failed.
 */
async function providerReachable(row: ProviderRecord): Promise<boolean> {
  const endpoint = modelsEndpointFor(row);
  if (!endpoint) return false;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(endpoint, {
      headers: {
        Authorization: `Bearer ${row.apiKey}`,
        'Content-Type': 'application/json',
      },
      signal: controller.signal,
      cache: 'no-store',
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

export interface DiscoveryResult {
  models: DiscoveredModel[];
  /**
   * The providers that answered. A provider that could not be reached is not
   * in this list, and its models are left alone rather than treated as gone.
   */
  answeredProviders: string[];
  /** The providers that could not be reached. */
  failedProviders: string[];
}

/**
 * Discovers every model across every enabled provider and collapses the
 * duplicates.
 *
 * When two providers offer the same model, the one with the lower priority
 * number wins, because that is the backend we would actually route to first.
 */
export async function discoverModels(): Promise<DiscoveryResult> {
  const providers = await getEnabledProviders();
  const usable = providers.filter((p) => p.apiKey && p.apiKey.trim());
  if (usable.length === 0) {
    return { models: [], answeredProviders: [], failedProviders: [] };
  }

  const results = await Promise.all(
    usable.map(async (row) => {
      const models = await fetchLiveModels(row);
      // An empty list is either a provider that serves no models, or one that
      // could not be reached. The two are told apart by whether the request
      // worked at all.
      return { row, models, reached: models.length > 0 || await providerReachable(row) };
    })
  );

  // First sighting of a signature wins, so providers are visited in priority
  // order.
  const bySignature = new Map<string, DiscoveredModel>();

  for (const { row, models } of results) {
    for (const model of models) {
      if (!model?.id) continue;

      // OpenRouter publishes its own router entries under an "openrouter/"
      // prefix. They route between models rather than being models, and this
      // gateway does its own routing, so publishing them would only confuse
      // the catalogue. Filtering them here also keeps the published id
      // "aether-auto" free for the gateway's own auto-selection sentinel.
      if (model.id.toLowerCase().startsWith('openrouter/')) continue;

      // Only language models can answer a chat completion.
      if (!isChatModel(model)) continue;

      const signature = canonicalSignature(model.id);
      if (!signature) continue;
      if (bySignature.has(signature)) continue;

      const input = inputPrice(model);
      const output = outputPrice(model);
      const capabilities = inferCapabilities(model);
      const tier = inferTier(model, input, output);
      const slug = buildOurSlug(model.id);
      const { vendor, group } = deriveVendorAndGroup(model.id);

      // The gateway reserves "auto" and "aether-auto" for automatic model
      // selection, so a model that would claim either id is not published.
      if (slug === 'aether-auto') continue;

      bySignature.set(signature, {
        slug,
        vendor,
        group,
        displayName: humanizeModelName(model.id),
        description: cleanDescription(model.description)?.slice(0, 400) || null,
        providerId: row.id,
        providerName: row.name,
        upstreamModel: model.id,
        upstreamSignature: signature,
        contextWindow: contextWindow(model),
        maxOutputTokens: model.max_tokens || 8192,
        inputPricePerMillion: input,
        outputPricePerMillion: output,
        isFree: input === 0 && output === 0,
        isAutoSelectable: true,
        tier,
        capabilities,
        sortOrder: TIER_ORDER[tier] ?? 1,
      });
    }
  }

  return {
    models: [...bySignature.values()].sort(
      (a, b) => a.sortOrder - b.sortOrder || a.displayName.localeCompare(b.displayName)
    ),
    answeredProviders: results.filter((r) => r.reached).map((r) => r.row.id),
    failedProviders: results.filter((r) => !r.reached).map((r) => r.row.id),
  };
}

/**
 * Writes the discovered catalogue into the database.
 *
 * Models we already published are updated in place so the slug stays stable.
 * Models that vanished upstream are disabled rather than deleted, because a
 * key may reference them.
 *
 * The write is one bulk upsert rather than a row at a time. The catalogue runs
 * to several hundred models, and inserting them one by one over a network
 * connection to a pooled database took minutes, which is long enough for the
 * request that triggered it to time out.
 */
export async function syncCatalog(): Promise<{ added: number; updated: number; disabled: number }> {
  const discovery = await discoverModels();
  const discovered = discovery.models;
  if (discovered.length === 0) return { added: 0, updated: 0, disabled: 0 };

  const existingModels = await prisma.gatewayModel.findMany({
    select: { id: true, slug: true, providerId: true },
  });
  const existingSlugs = new Set(existingModels.map((m) => m.slug));

  const added = discovered.filter((m) => !existingSlugs.has(m.slug)).length;
  const updated = discovered.length - added;

  const now = new Date();

  // One statement for the whole catalogue. `ON CONFLICT` on the slug keeps the
  // published id stable, which is the whole point of owning the id.
  const rows = discovered.map((model) => Prisma.sql`(
    ${crypto.randomUUID()},
    ${model.slug},
    ${model.displayName},
    ${model.description},
    ${model.providerId},
    ${model.upstreamModel},
    ${model.upstreamSignature},
    ${model.vendor},
    ${model.group},
    ${model.contextWindow},
    ${model.maxOutputTokens},
    ${model.inputPricePerMillion},
    ${model.outputPricePerMillion},
    ${model.isFree},
    true,
    ${model.isAutoSelectable},
    ${model.tier},
    ${model.capabilities.join(',')},
    ${model.sortOrder},
    ${now},
    ${now}
  )`);

  await prisma.$executeRaw`
    INSERT INTO "GatewayModel" (
      "id", "slug", "displayName", "description", "providerId", "upstreamModel",
      "upstreamSignature", "vendor", "group", "contextWindow", "maxOutputTokens",
      "inputPricePerMillion", "outputPricePerMillion", "isFree", "isEnabled",
      "isAutoSelectable", "tier", "capabilities", "sortOrder", "createdAt", "updatedAt"
    ) VALUES ${Prisma.join(rows)}
    ON CONFLICT ("slug") DO UPDATE SET
      "displayName" = EXCLUDED."displayName",
      "description" = EXCLUDED."description",
      "providerId" = EXCLUDED."providerId",
      "upstreamModel" = EXCLUDED."upstreamModel",
      "upstreamSignature" = EXCLUDED."upstreamSignature",
      "vendor" = EXCLUDED."vendor",
      "group" = EXCLUDED."group",
      "contextWindow" = EXCLUDED."contextWindow",
      "maxOutputTokens" = EXCLUDED."maxOutputTokens",
      "inputPricePerMillion" = EXCLUDED."inputPricePerMillion",
      "outputPricePerMillion" = EXCLUDED."outputPricePerMillion",
      "isFree" = EXCLUDED."isFree",
      "isEnabled" = true,
      "isAutoSelectable" = EXCLUDED."isAutoSelectable",
      "tier" = EXCLUDED."tier",
      "capabilities" = EXCLUDED."capabilities",
      "sortOrder" = EXCLUDED."sortOrder",
      "updatedAt" = EXCLUDED."updatedAt"
  `;

  // Disable catalogue entries whose upstream model is gone. They stay in the
  // table so existing keys that reference them keep resolving to a clear
  // "model unavailable" error rather than a generic 404.
  //
  // Only the models of a provider that answered are considered. A provider
  // that could not be reached is not evidence that its models are gone, and
  // treating a network blip as a withdrawal emptied the catalogue once: a
  // single failed request took hundreds of models out of rotation.
  const liveSlugs = new Set(discovered.map((d) => d.slug));
  const answered = new Set(discovery.answeredProviders);

  const stale = existingModels.filter((m) => {
    if (liveSlugs.has(m.slug)) return false;
    // A model whose provider did not answer keeps whatever state it had.
    return answered.has(m.providerId);
  });

  let disabled = 0;
  if (stale.length > 0) {
    const result = await prisma.gatewayModel.updateMany({
      where: { id: { in: stale.map((m) => m.id) } },
      data: { isEnabled: false, isAutoSelectable: false },
    });
    disabled = result.count;
  }

  if (discovery.failedProviders.length > 0) {
    console.warn(
      `[Gateway] ${discovery.failedProviders.length} provider(s) could not be reached. ` +
        'Their models were left as they were.'
    );
  }

  return { added, updated, disabled };
}

/**
 * Builds the catalogue in the background when it has never been built.
 *
 * A fresh deployment would otherwise show an empty model list until somebody
 * remembered to press the sync button in the admin dashboard. The sync is
 * fired without awaiting it so a page render is not held up by two upstream
 * catalogue fetches, and concurrent callers collapse onto one run.
 */
let bootstrapInFlight: Promise<void> | null = null;
let lastBootstrapAttempt = 0;

/** How long to wait before trying the bootstrap again after a failed run. */
const BOOTSTRAP_COOLDOWN_MS = 60_000;

async function bootstrapCatalogIfEmpty(): Promise<void> {
  // A cooldown stops a deployment with no provider keys from turning every
  // request into two upstream catalogue fetches.
  if (Date.now() - lastBootstrapAttempt < BOOTSTRAP_COOLDOWN_MS) return;
  if (bootstrapInFlight) return bootstrapInFlight;

  lastBootstrapAttempt = Date.now();

  try {
    const count = await prisma.gatewayModel.count();
    if (count > 0) return;
  } catch {
    // A database read failure here is not fatal. The catalogue read that
    // follows reports the real problem.
    return;
  }

  bootstrapInFlight = (async () => {
    try {
      const result = await syncCatalog();
      console.log(
        `[Gateway] Catalogue bootstrapped: ${result.added} added, ${result.updated} updated, ${result.disabled} disabled.`
      );
    } catch (err: unknown) {
      console.warn('[Gateway] Catalogue bootstrap failed:', (err as Error).message);
    } finally {
      bootstrapInFlight = null;
    }
  })();

  await bootstrapInFlight.catch(() => undefined);
}

/**
 * Takes a published model out of the catalogue.
 *
 * A provider can list a model in its catalogue and then stop serving it, and
 * the listing stays until the next sync. When that happens at request time
 * the entry is worthless: the catalogue maps the slug to one provider, so if
 * that provider will not serve the model, nothing will. Taking it out stops
 * the automatic picker from choosing it again.
 */
export async function disableModel(slug: string, providerName: string): Promise<void> {
  try {
    const model = await prisma.gatewayModel.findUnique({
      where: { slug },
      select: { id: true, provider: { select: { name: true } } },
    });
    if (!model || model.provider.name !== providerName) return;

    await prisma.gatewayModel.update({
      where: { id: model.id },
      data: { isEnabled: false, isAutoSelectable: false },
    });
  } catch {
    // Failing to tidy the catalogue must not fail the request.
  }
}

/** The published catalogue, joined with its provider. */
export async function listCatalog(options?: { includeDisabled?: boolean }) {
  // Kick off a build when the catalogue is empty, without blocking the read.
  void bootstrapCatalogIfEmpty();

  return prisma.gatewayModel.findMany({
    where: options?.includeDisabled ? {} : { isEnabled: true },
    orderBy: [{ sortOrder: 'asc' }, { displayName: 'asc' }],
    include: {
      provider: {
        select: { name: true, displayName: true, type: true, isEnabled: true },
      },
    },
  });
}
/** One catalogue entry by its published slug. */
export async function getModelBySlug(slug: string) {
  return prisma.gatewayModel.findUnique({
    where: { slug },
    include: {
      provider: {
        select: { name: true, displayName: true, type: true, apiUrl: true, apiKey: true, isEnabled: true },
      },
    },
  });
}
