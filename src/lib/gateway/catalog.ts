import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import { ProviderRecord, getEnabledProviders, modelsUrl, isKeylessProvider } from './providers';
import {
  fetchPublicModelMetadata,
  lookupKnownModel,
  synthesizeModelDescription,
} from './model-intelligence';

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
 *   xKiro and friends: context_length, max_output_tokens,
 *                      pricing.{input,output} quoted per million tokens with a
 *                      unit field, capabilities as an object of booleans,
 *                      modality, display_name, access_tier, owned_by
 */
export interface LiveModel {
  id: string;
  name?: string;
  display_name?: string;
  description?: string;
  context_length?: number;
  context_window?: number;
  max_tokens?: number;
  max_output_tokens?: number;
  pricing?: {
    prompt?: string;
    completion?: string;
    input?: string | number;
    output?: string | number;
    promptTextTokens?: string | number;
    completionTextTokens?: string | number;
    /** The unit the prices are quoted in, e.g. "per_1m_tokens". */
    unit?: string;
    currency?: string;
  };
  architecture?: { modality?: string; input_modalities?: string[]; output_modalities?: string[] };
  /** Groq reports the modalities at the top level rather than under architecture. */
  input_modalities?: string[];
  output_modalities?: string[];
  modalities?: { input?: string[]; output?: string[] };
  tags?: Array<string | { name?: string }>;
  /** Some providers report capabilities as an object of booleans. */
  capabilities?: Record<string, boolean> | string[];
  supported_parameters?: string[];
  tools?: boolean;
  reasoning?: boolean;
  top_provider?: { context_length?: number };
  type?: string;
  /** The kind of model, e.g. "chat". */
  modality?: string;
  /** "free", "paid" or "premium". */
  access_tier?: string;
  /**
   * The provider's own attribution field.
   *
   * It is not the maker. On a reseller it names the reseller, and on a
   * gateway it names whichever backend serves the model. It is read for
   * diagnostics only and never published.
   */
  owned_by?: string;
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
  /** The kind of work the model does. */
  kind: ModelKind;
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
  /**
   * Every provider that serves this model.
   *
   * The first entry is the one the catalogue points at. The rest are the
   * fallback order for the same model, which is what the gateway needs when
   * the first provider refuses the request.
   */
  offerings: ProviderOffering[];
}

/** One provider serving a model, and the id it uses there. */
export interface ProviderOffering {
  providerId: string;
  providerName: string;
  upstreamModel: string;
  /** Whether this is the provider the catalogue points at. */
  isPrimary: boolean;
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

  // Drop vendor / namespace routing prefixes ("meta-llama/", "accounts/fireworks/models/").
  const lastSlash = id.lastIndexOf('/');
  if (lastSlash !== -1) {
    id = id.slice(lastSlash + 1);
  }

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
 * The kinds of work a model can do.
 *
 * The Vercel AI Gateway serves nine kinds of model, and only one of them is
 * a language model. The rest are video generation, image generation,
 * embedding, reranking, speech, transcription, evaluation, and realtime voice.
 *
 * Each kind has its own endpoint, so the catalogue has to say which is which.
 * A request for one kind is refused for the others, and the automatic picker
 * only ever considers a chat model.
 */
export type ModelKind = 'chat' | 'image' | 'audio' | 'video' | 'other';

/**
 * The kind of work a model does.
 *
 * Vercel states the kind outright in `type`. xKiro uses `modality`. Everyone
 * else describes the output, and a listing that says nothing is a chat model,
 * because that is what a model is unless it says otherwise.
 */
export function modelKind(model: LiveModel): ModelKind {
  const stated = (model.type || model.modality || '').toLowerCase();

  switch (stated) {
    case 'language':
    case 'model':
    case 'chat':
      return 'chat';
    case 'image':
    case 'image_generation':
      return 'image';
    case 'video':
    case 'video_generation':
      return 'video';
    case 'embedding':
    case 'embeddings':
      return 'other';
    case 'realtime':
    case 'live':
      // Realtime voice is a live conversation over a socket, not a request
      // with an answer at the end of it. It is not something the gateway has
      // an endpoint for yet.
      return 'other';
    case 'speech':
    case 'text_to_speech':
    case 'tts':
    case 'transcription':
    case 'speech_to_text':
    case 'stt':
      return 'audio';
    default:
      break;
  }

  // The output modality is the signal. Vercel puts it in `modalities`, and
  // OpenRouter and Groq report it as a list of strings.
  const output =
    model.output_modalities ||
    model.architecture?.output_modalities ||
    (model.modalities?.output?.length ? model.modalities.output : undefined);

  if (output?.length) {
    // Multimodal chat models emit text alongside image/audio (e.g. gpt-4o-audio-preview).
    if (output.includes('text')) return 'chat';
    if (output.includes('audio') || output.includes('speech')) return 'audio';
    if (output.includes('image')) return 'image';
    if (output.includes('video')) return 'video';
    // A transcription is text out, but it is an audio model: the request has
    // audio in it and the answer is not a conversation.
    if (output.includes('transcription')) return 'audio';
  }

  const input =
    model.input_modalities ||
    model.architecture?.input_modalities ||
    (model.modalities?.input?.length ? model.modalities.input : undefined);

  if (input?.includes('audio') && !output?.includes('text')) return 'audio';

  // Nothing to go on, so it is a chat model. That is what a model is unless
  // it says otherwise.
  return 'chat';
}

/**
 * Which way the audio goes.
 *
 * A speech model turns text into audio. A transcription model turns audio
 * into text. They share an endpoint shape but not a direction.
 */
export function audioDirection(model: LiveModel): 'speech' | 'transcription' {
  const stated = (model.type || model.modality || '').toLowerCase();
  if (stated.includes('transcription') || stated.includes('speech_to_text')) {
    return 'transcription';
  }

  const input =
    model.input_modalities ||
    model.architecture?.input_modalities ||
    (model.modalities?.input?.length ? model.modalities.input : undefined);

  if (input?.includes('audio')) return 'transcription';
  return 'speech';
}

/** Whether a model can answer a chat completion. Exported for the probes. */
export function isChatModel(model: LiveModel): boolean {
  return modelKind(model) === 'chat';
}

/**
 * Reads a provider's price into a per-million figure.
 *
 * Two conventions are in the wild. The OpenAI one quotes dollars per token as
 * a string, like "0.00000012". The other quotes dollars per million tokens as
 * a number, and says so in a unit field.
 *
 * Getting this backwards is expensive: a price of 0.75 read as a per-token
 * figure becomes 750,000 per million, and a free model looks like an
 * expensive one.
 */
function pricePerMillion(value: string | number | undefined, unit?: string): number {
  if (value === undefined || value === null || value === '') return 0;
  const parsed = typeof value === 'number' ? value : Number.parseFloat(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return 0;

  // The provider says the price is already per million, or the number is >= 0.01
  // (per-token figures are always < 0.001, e.g. 0.000015 for $15/1M).
  if ((unit && /1m|million/i.test(unit)) || parsed >= 0.01) {
    return Number(parsed.toFixed(4));
  }

  return Number((parsed * 1_000_000).toFixed(4));
}

/** The input price per million tokens. Exported for the probes. */
export function inputPrice(model: LiveModel): number {
  const pricing = model.pricing;
  return pricePerMillion(
    (pricing?.prompt ?? pricing?.input ?? pricing?.promptTextTokens) as string | number | undefined,
    pricing?.unit
  );
}

/** The output price per million tokens. Exported for the probes. */
export function outputPrice(model: LiveModel): number {
  const pricing = model.pricing;
  return pricePerMillion(
    (pricing?.completion ?? pricing?.output ?? pricing?.completionTextTokens) as string | number | undefined,
    pricing?.unit
  );
}

/** The context window, whichever field the provider used. */
function contextWindow(model: LiveModel, fallback?: number): number {
  return (
    model.context_length ||
    model.context_window ||
    model.top_provider?.context_length ||
    fallback ||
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

  const tags = (model.tags || [])
    .map((t) =>
      typeof t === 'string'
        ? t
        : typeof t === 'object' && t !== null && 'name' in t
        ? String((t as { name?: string }).name || '')
        : ''
    )
    .filter(Boolean)
    .map((t) => t.toLowerCase());

  const modalities = [
    ...(model.modalities?.input || []),
    ...(model.input_modalities || []),
    ...(model.architecture?.input_modalities || []),
  ]
    .map((m) => (typeof m === 'string' ? m.toLowerCase() : ''))
    .filter(Boolean);

  const parameters = (model.supported_parameters || [])
    .map((p) => (typeof p === 'string' ? p.toLowerCase() : ''))
    .filter(Boolean);

  // Some providers report capabilities as an object of booleans or array of strings.
  const flags =
    model.capabilities && !Array.isArray(model.capabilities) && typeof model.capabilities === 'object'
      ? Object.entries(model.capabilities)
          .filter(([, on]) => on === true)
          .map(([name]) => String(name).toLowerCase())
      : [];

  const flagList = Array.isArray(model.capabilities)
    ? model.capabilities
        .map((c) =>
          typeof c === 'string'
            ? c.toLowerCase()
            : typeof c === 'object' && c !== null && 'name' in c
            ? String((c as { name?: string }).name || '').toLowerCase()
            : ''
        )
        .filter(Boolean)
    : [];

  if (
    tags.includes('vision') ||
    flags.includes('vision') ||
    flagList.includes('vision') ||
    modalities.includes('image') ||
    modalities.includes('video')
  ) {
    caps.add('vision');
  }
  if (
    tags.includes('reasoning') ||
    flags.includes('reasoning') ||
    flagList.includes('reasoning') ||
    parameters.includes('reasoning') ||
    parameters.includes('include_reasoning') ||
    model.reasoning === true
  ) {
    caps.add('reasoning');
  }
  if (
    tags.includes('tool-use') ||
    tags.includes('tools') ||
    flags.includes('tools') ||
    flagList.includes('tools') ||
    parameters.includes('tools') ||
    parameters.includes('tool_choice') ||
    model.tools === true
  ) {
    caps.add('tools');
  }

  // Fall back to the id when the provider published no metadata at all.
  if (
    tags.length === 0 &&
    flags.length === 0 &&
    flagList.length === 0 &&
    modalities.length === 0 &&
    parameters.length === 0
  ) {
    const haystack = `${model.id || ''} ${model.name || ''} ${model.display_name || ''} ${model.architecture?.modality || ''}`.toLowerCase();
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
  allenai: 'AllenAI',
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
  ai21labs: 'AI21',
  '01-ai': '01.AI',
  'a16z-infra': 'Inflection',
  mistral: 'Mistral',
  'nv-mistralai': 'Mistral',
  nousresearch: 'Nous',
  'nous-research': 'Nous',
  spacexai: 'xAI',
  thinkingmachines: 'Thinking Machines',
  'thinking-machines': 'Thinking Machines',
  quiverai: 'QuiverAI',
  'deepseek-ai': 'DeepSeek',
  deepseekai: 'DeepSeek',
  snowflake: 'Snowflake',
  databricks: 'Databricks',
  adept: 'Adept',
  aisingapore: 'AI Singapore',
  bigcode: 'BigCode',
  zyphra: 'Zyphra',
  poolside: 'Poolside',
  'inference-net': 'Inference Net',
  sensenova: 'SenseNova',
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
  antigravity: 'Antigravity',
  lyria: 'Lyria',
  deep: 'Deep Research',
  aqa: 'AQA',
};

/**
 * The maker of a model family, for the listings whose id carries no vendor
 * prefix.
 *
 * A reseller lists other people's models without a prefix, so the prefix
 * cannot be used. The family name is the next best thing, and these are the
 * families whose maker is not in doubt.
 */
const FAMILY_VENDORS: Record<string, string> = {
  gpt: 'OpenAI',
  chatgpt: 'OpenAI',
  dall: 'OpenAI',
  whisper: 'OpenAI',
  text: 'OpenAI',
  o1: 'OpenAI',
  o3: 'OpenAI',
  claude: 'Anthropic',
  gemini: 'Google',
  gemma: 'Google',
  palm: 'Google',
  banana: 'Google',
  nano: 'Google',
  lyria: 'Google',
  antigravity: 'Google',
  deep: 'Google',
  aqa: 'Google',
  llama: 'Meta',
  codellama: 'Meta',
  mistral: 'Mistral',
  mixtral: 'Mistral',
  ministral: 'Mistral',
  magistral: 'Mistral',
  devstral: 'Mistral',
  codestral: 'Mistral',
  qwen: 'Alibaba',
  qwq: 'Alibaba',
  deepseek: 'DeepSeek',
  glm: 'Zhipu',
  kimi: 'Moonshot',
  minimax: 'MiniMax',
  nemotron: 'NVIDIA',
  doubao: 'ByteDance',
  step: 'StepFun',
  command: 'Cohere',
  aya: 'Cohere',
  north: 'Cohere',
  tiny: 'Cohere',
  grok: 'xAI',
  flux: 'Black Forest Labs',
  recraft: 'Recraft',
  ideogram: 'Ideogram',
  stable: 'Stability AI',
  sdxl: 'Stability AI',
  allam: 'SDAIA',
  mimo: 'Xiaomi',
  longcat: 'Meituan',
};

/**
 * Works out who makes a model and which family it belongs to, from its id.
 *
 * The id looks like "meta-llama/llama-3.3-70b-instruct" at one provider and
 * "llama-3.3-70b-versatile" at another, so the vendor is taken from the
 * prefix when there is one and the family from the model name.
 *
 * When there is no prefix the family decides, and a family that is not in the
 * table is left unsaid rather than guessed at.
 */
export function deriveVendorAndGroup(upstreamModel: string): {
  vendor: string;
  group: string;
} {
  let id = (upstreamModel || '').toLowerCase();
  // Strip Google's API path prefix "models/" so vendor is not classified as "models"
  if (id.startsWith('models/')) {
    id = id.slice(7);
  }
  const slash = id.indexOf('/');
  const rawVendor = slash > 0 ? id.slice(0, slash) : '';
  const modelPart = slash > 0 ? id.slice(slash + 1) : id;

  // The family is the leading alphabetic run of the model name, so
  // "llama-3.3-70b" is Llama and "gpt-4o" is GPT.
  const head = modelPart.split(/[-_.]/).find((part) => /^[a-z]/.test(part)) || '';
  const key = head.replace(/\d+$/, '');
  const group = FAMILY_NAMES[key] || titleCase(key) || 'Other';

  // The maker comes from the prefix when there is one. Without a prefix the
  // family is used, and only for families whose maker is known.
  const vendor =
    VENDOR_NAMES[rawVendor] ||
    (rawVendor
      ? titleCase(rawVendor.replace(/-/g, ' '))
      : FAMILY_VENDORS[key] || 'Unknown');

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
/**
 * What a provider said when it was asked for its model list.
 *
 * The distinction between "answered with no models" and "did not answer" is
 * the difference between a catalogue that shrinks and one that stays put.
 */
export interface LiveListing {
  /** The models the provider listed. */
  models: LiveModel[];
  /**
   * Whether the provider answered.
   *
   * A provider that could not be reached is not evidence that its models are
   * gone. Treating a timeout as an empty listing took every model off a
   * provider at once, and the next request for one of them came back as
   * "unknown model".
   */
  reached: boolean;
  /** Detailed reason when reached is false */
  reason?: string;
}

/**
 * Asks a provider what it serves.
 *
 * A provider that cannot be reached returns no models and says so, rather
 * than returning an empty list that looks like a provider with nothing.
 */
export async function fetchLiveModels(row: ProviderRecord): Promise<LiveListing> {
  const isKeyless = isKeylessProvider(row.name) || isKeylessProvider(row.apiUrl);
  if (!row.apiKey && !isKeyless) return { models: [], reached: false, reason: 'Missing API key' };

  const endpoint = modelsEndpointFor(row);
  if (!endpoint) return { models: [], reached: false, reason: 'No models endpoint' };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);

  try {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'User-Agent': 'Mozilla/5.0 (compatible; AetherGateway/1.0)',
    };
    if (row.apiKey) {
      headers.Authorization = `Bearer ${row.apiKey}`;
    }

    const res = await fetch(endpoint, {
      headers,
      signal: controller.signal,
      cache: 'no-store',
    });

    if (!res.ok) {
      console.warn(`[Gateway] Provider ${row.name} returned ${res.status} for ${endpoint}`);
      const reason =
        res.status === 401
          ? '401 Invalid or expired API key'
          : res.status === 403
          ? '403 Forbidden'
          : res.status === 404
          ? '404 Endpoint not found'
          : res.status === 429
          ? '429 Rate limited'
          : `HTTP ${res.status}`;
      return { models: [], reached: false, reason };
    }

    const json = (await res.json()) as { data?: LiveModel[]; models?: LiveModel[] } | LiveModel[];
    const list = Array.isArray(json) ? json : (json?.data || json?.models);

    // A body without a model list is not a provider with no models. It is a
    // response the gateway cannot read, and it says nothing about what the
    // provider serves.
    if (!Array.isArray(list)) {
      console.warn(`[Gateway] Provider ${row.name} response has no model list`);
      return { models: [], reached: false, reason: 'Unrecognized JSON model list' };
    }

    return { models: list, reached: true };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`[Gateway] Failed to fetch models from ${row.name}: ${message}`);
    const reason = message.includes('abort') ? 'Connection timed out' : message;
    return { models: [], reached: false, reason };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Derives the models endpoint from the provider's URL.
 *
 * The operator gives a base URL, so the models endpoint is built from it the
 * same way the chat endpoint is. A provider that does not publish a model
 * list returns null, and the catalogue has nothing from it.
 */
function modelsEndpointFor(row: ProviderRecord): string | null {
  const url = row.apiUrl || '';

  if (row.name === 'vercel' || url.includes('ai-gateway.vercel.sh')) {
    return 'https://ai-gateway.vercel.sh/v1/models';
  }
  if (row.name === 'google' || url.includes('generativelanguage.googleapis.com')) {
    return 'https://generativelanguage.googleapis.com/v1beta/openai/models';
  }
  if (url.includes('/ai/run')) {
    return null; // Cloudflare's Workers AI has no OpenAI-shaped model list.
  }
  return modelsUrl(url);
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
  /** The providers that were enabled but had no API key configured. */
  unauthenticatedProviders?: string[];
  /** How many models each provider lists, and how many the catalogue serves. */
  perProvider: ProviderSyncReport[];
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
  const unauthenticated = providers.filter(
    (p) => (!p.apiKey || !p.apiKey.trim()) && !isKeylessProvider(p.name) && !isKeylessProvider(p.apiUrl)
  );

  if (unauthenticated.length > 0) {
    for (const p of unauthenticated) {
      console.warn(
        `[Gateway] Provider "${p.name}" (${p.displayName}) is marked enabled but has NO API key configured! Automatically disabling it to protect routing.`
      );
      if (typeof prisma?.provider?.update === 'function') {
        prisma.provider
          .update({
            where: { id: p.id },
            data: { isEnabled: false },
          })
          .catch(() => {});
      }
      if (typeof prisma?.gatewayModel?.updateMany === 'function') {
        prisma.gatewayModel
          .updateMany({
            where: { providerId: p.id },
            data: { isEnabled: false, isAutoSelectable: false },
          })
          .catch(() => {});
      }
    }
  }

  const usable = providers.filter(
    (p) => (p.apiKey && p.apiKey.trim()) || isKeylessProvider(p.name) || isKeylessProvider(p.apiUrl)
  );
  if (usable.length === 0) {
    return {
      models: [],
      answeredProviders: [],
      failedProviders: [],
      unauthenticatedProviders: unauthenticated.map((p) => p.name),
      perProvider: [],
    };
  }

  const [results, publicMetaMap] = await Promise.all([
    Promise.all(
      usable.map(async (row) => {
        const listing = await fetchLiveModels(row);
        return { row, models: listing.models, reached: listing.reached, reason: listing.reason };
      })
    ),
    fetchPublicModelMetadata(),
  ]);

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

      // The kind of work the model does. Every kind is published, because a
      // gateway that serves speech and pictures needs to list them. Each has
      // its own endpoint, and the endpoint refuses a model of the wrong kind.
      const kind = modelKind(model);

      // Reranking, evaluation, embedding and realtime voice are not something
      // a caller can reach with a request yet, so they stay out of the
      // catalogue rather than being listed as something they cannot call.
      if (kind === 'other') continue;

      const signature = canonicalSignature(model.id);
      if (!signature) continue;

      const known = lookupKnownModel(model.id);
      const onlineMeta = publicMetaMap.get(signature);

      const rawInput = inputPrice(model);
      const rawOutput = outputPrice(model);
      const hasExplicitFreeTag =
        model.access_tier === 'free' || /:free$/i.test(model.id);
      const hasExplicitPaidTier =
        model.access_tier === 'paid' || model.access_tier === 'premium';

      // If the upstream provider omitted pricing (or reported 0 for a commercial paid model
      // like Claude/GPT/Gemini Pro without an explicit `:free` tag), fall back to online/known pricing.
      let input = rawInput;
      let output = rawOutput;
      if (
        input === 0 &&
        output === 0 &&
        !hasExplicitFreeTag &&
        (model.pricing === undefined || known?.isPaidCommercial || hasExplicitPaidTier)
      ) {
        input = onlineMeta?.inputPricePerMillion ?? known?.inputPricePerMillion ?? 0;
        output = onlineMeta?.outputPricePerMillion ?? known?.outputPricePerMillion ?? 0;
      }

      const capabilities =
        kind === 'chat'
          ? inferCapabilities(model)
          : kind === 'audio'
            ? [audioDirection(model)]
            : [kind];
      const tier = inferTier(model, input, output);
      const slug = buildOurSlug(model.id);
      const { vendor, group } = deriveVendorAndGroup(model.id);

      // The gateway reserves "auto" and "aether-auto" for automatic model
      // selection, so a model that would claim either id is not published.
      if (slug === 'aether-auto') continue;

      // A model is free only when explicitly tagged free, or when its resolved price is 0
      // and it is not a paid commercial model.
      const isFree =
        hasExplicitFreeTag ||
        (!hasExplicitPaidTier && !known?.isPaidCommercial && input === 0 && output === 0);

      const resolvedContext = contextWindow(
        model,
        onlineMeta?.contextWindow ?? known?.contextWindow
      );
      const resolvedMaxOutput =
        model.max_tokens ||
        model.max_output_tokens ||
        onlineMeta?.maxOutputTokens ||
        known?.maxOutputTokens ||
        8192;
      const displayName = model.display_name?.trim() || humanizeModelName(model.id);
      const rawDescription =
        cleanDescription(model.description) ||
        cleanDescription(onlineMeta?.description ?? undefined) ||
        cleanDescription(
          synthesizeModelDescription({
            rawId: model.id,
            displayName,
            vendor,
            group,
            kind,
            contextWindow: resolvedContext,
            capabilities,
          })
        );

      const seen = bySignature.get(signature);
      if (seen) {
        if (seen.vendor === 'Unknown' && vendor !== 'Unknown') {
          seen.vendor = vendor;
        }
        // If the primary provider omitted pricing, context window, or description,
        // backfill from this secondary provider's richer metadata — unless the
        // primary listing is an explicitly free `:free` variant.
        const primaryExplicitlyFree = /:free$/i.test(seen.upstreamModel);
        if (
          !primaryExplicitlyFree &&
          seen.inputPricePerMillion === 0 &&
          seen.outputPricePerMillion === 0 &&
          (input > 0 || output > 0)
        ) {
          seen.inputPricePerMillion = input;
          seen.outputPricePerMillion = output;
          seen.isFree = false;
        }
        if (!seen.description && rawDescription) {
          seen.description = rawDescription.slice(0, 400);
        }
        if (seen.contextWindow === 128000 && resolvedContext !== 128000) {
          seen.contextWindow = resolvedContext;
        }
        if (!seen.offerings.some((o) => o.providerId === row.id)) {
          seen.offerings.push({
            providerId: row.id,
            providerName: row.name,
            upstreamModel: model.id,
            isPrimary: false,
          });
        }
        continue;
      }

      bySignature.set(signature, {
        slug,
        vendor,
        group,
        kind,
        displayName,
        description: rawDescription?.slice(0, 400) || null,
        providerId: row.id,
        providerName: row.name,
        upstreamModel: model.id,
        upstreamSignature: signature,
        contextWindow: resolvedContext,
        maxOutputTokens: resolvedMaxOutput,
        inputPricePerMillion: input,
        outputPricePerMillion: output,
        isFree,
        isAutoSelectable: true,
        tier,
        capabilities,
        sortOrder: TIER_ORDER[tier] ?? 1,
        offerings: [
          {
            providerId: row.id,
            providerName: row.name,
            upstreamModel: model.id,
            isPrimary: true,
          },
        ],
      });
    }
  }

  // Deduplicate on final published slug as a belt-and-suspenders guard against
  // hash/truncation collisions so bulk `ON CONFLICT ("slug")` never fails.
  const bySlug = new Map<string, DiscoveredModel>();
  for (const model of bySignature.values()) {
    const existing = bySlug.get(model.slug);
    if (!existing) {
      bySlug.set(model.slug, model);
    } else {
      for (const offering of model.offerings) {
        if (!existing.offerings.some((o) => o.providerId === offering.providerId)) {
          existing.offerings.push({ ...offering, isPrimary: false });
        }
      }
    }
  }

  // A model that no listing names a maker for takes the maker of its family,
  // when the family has exactly one. A reseller lists a model without a
  // prefix, and the maker lists the same model with one, so the maker is
  // known from the other listing even when the reseller's own is not.
  const makersByGroup = new Map<string, Set<string>>();
  for (const model of bySlug.values()) {
    if (model.vendor === 'Unknown' || !model.group) continue;
    const makers = makersByGroup.get(model.group) || new Set<string>();
    makers.add(model.vendor);
    makersByGroup.set(model.group, makers);
  }
  for (const model of bySlug.values()) {
    if (model.vendor !== 'Unknown' || !model.group) continue;
    const makers = makersByGroup.get(model.group);
    if (makers && makers.size === 1) {
      model.vendor = [...makers][0];
    }
  }

  const dedupedModels = [...bySlug.values()];

  return {
    models: dedupedModels.sort(
      (a, b) => a.sortOrder - b.sortOrder || a.displayName.localeCompare(b.displayName)
    ),
    answeredProviders: results.filter((r) => r.reached).map((r) => r.row.id),
    failedProviders: results.filter((r) => !r.reached).map((r) => r.row.id),
    unauthenticatedProviders: unauthenticated.map((p) => p.name),
    perProvider: results.map(({ row, models, reached, reason }) => ({
      name: row.name,
      listed: models.length,
      serving: dedupedModels.filter((m) => m.providerId === row.id).length,
      reachable: reached,
      reason,
    })),
  };
}

const BULK_INSERT_CHUNK_SIZE = 500;

/**
 * Writes the discovered catalogue into the database.
 *
 * Models we already published are updated in place so the slug stays stable.
 * Models that vanished upstream are disabled rather than deleted, because a
 * key may reference them.
 *
 * The write is chunked into bulk upserts rather than a row at a time so large
 * catalogues stay well inside Postgres parameter limits and request timeouts.
 */
export async function syncCatalog(): Promise<{
  added: number;
  updated: number;
  disabled: number;
  perProvider: ProviderSyncReport[];
}> {
  const discovery = await discoverModels();
  const discovered = discovery.models;

  const existingModels = await prisma.gatewayModel.findMany({
    select: { id: true, slug: true, providerId: true },
  });
  const existingSlugs = new Set(existingModels.map((m) => m.slug));

  const added = discovered.filter((m) => !existingSlugs.has(m.slug)).length;
  const updated = discovered.length - added;

  const now = new Date();

  if (discovered.length > 0) {
    // Bulk upsert in bounded chunks. `ON CONFLICT` on the slug keeps the
    // published id stable, which is the whole point of owning the id.
    for (let i = 0; i < discovered.length; i += BULK_INSERT_CHUNK_SIZE) {
      const batch = discovered.slice(i, i + BULK_INSERT_CHUNK_SIZE);
      const rows = batch.map((model) => Prisma.sql`(
        ${crypto.randomUUID()},
        ${model.slug},
        ${model.displayName},
        ${model.description},
        ${model.providerId},
        ${model.upstreamModel},
        ${model.upstreamSignature},
        ${model.vendor},
        ${model.group},
        ${model.kind},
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
          "upstreamSignature", "vendor", "group", "kind", "contextWindow", "maxOutputTokens",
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
          "kind" = EXCLUDED."kind",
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
    }
  }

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

  // A provider that has been switched off has withdrawn its models for good.
  // They are not waiting for a network to come back.
  const switchedOff = new Set(
    (await prisma.provider.findMany({
      where: { isEnabled: false },
      select: { id: true },
    })).map((p) => p.id)
  );

  const stale = existingModels.filter((m) => {
    if (liveSlugs.has(m.slug)) return false;
    if (switchedOff.has(m.providerId)) return true;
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

  // Record which providers serve each published model, so the gateway can
  // fail over to the same model on a different backend.
  if (discovered.length > 0 || switchedOff.size > 0) {
    await writeOfferings(discovered, [...answered, ...switchedOff]);
  }

  if (discovery.failedProviders.length > 0) {
    console.warn(
      `[Gateway] ${discovery.failedProviders.length} provider(s) could not be reached. ` +
        'Their models were left as they were.'
    );
  }

  invalidateCatalogCache();
  return { added, updated, disabled, perProvider: discovery.perProvider };
}

/**
 * Writes the list of providers that serve each published model.
 *
 * Only offerings belonging to providers that answered or were explicitly
 * switched off are replaced, so a temporarily unreachable provider retains its
 * failover offerings.
 */
async function writeOfferings(
  discovered: DiscoveredModel[],
  authoritativeProviderIds: string[]
): Promise<void> {
  const uniqueProviderIds = [...new Set(authoritativeProviderIds)];
  const synced =
    discovered.length > 0
      ? await prisma.gatewayModel.findMany({
          where: { slug: { in: discovered.map((d) => d.slug) } },
          select: { id: true, slug: true },
        })
      : [];
  const idBySlug = new Map(synced.map((m) => [m.slug, m.id]));

  const rows = discovered.flatMap((model) => {
    const modelId = idBySlug.get(model.slug);
    if (!modelId) return [];
    const ts = new Date();
    return model.offerings.map((offering) =>
      Prisma.sql`(
        ${crypto.randomUUID()},
        ${modelId},
        ${offering.providerId},
        ${offering.upstreamModel},
        ${offering.isPrimary},
        true,
        ${ts},
        ${ts}
      )`
    );
  });

  if (uniqueProviderIds.length === 0 && rows.length === 0) return;

  const run = async (db: typeof prisma) => {
    if (uniqueProviderIds.length > 0) {
      await db.gatewayOffering.deleteMany({
        where: { providerId: { in: uniqueProviderIds } },
      });
    }

    for (let i = 0; i < rows.length; i += BULK_INSERT_CHUNK_SIZE) {
      const batch = rows.slice(i, i + BULK_INSERT_CHUNK_SIZE);
      await db.$executeRaw`
        INSERT INTO "GatewayOffering" (
          "id", "modelId", "providerId", "upstreamModel", "isPrimary", "isLive",
          "createdAt", "updatedAt"
        ) VALUES ${Prisma.join(batch)}
        ON CONFLICT ("modelId", "providerId") DO UPDATE SET
          "upstreamModel" = EXCLUDED."upstreamModel",
          "isPrimary" = EXCLUDED."isPrimary",
          "isLive" = true,
          "updatedAt" = EXCLUDED."updatedAt"
      `;
    }
  };

  if (typeof prisma.$transaction === 'function') {
    await prisma.$transaction(async (tx) => run((tx ?? prisma) as typeof prisma));
  } else {
    await run(prisma);
  }
}

export interface ProviderSyncReport {
  /** The provider's name. */
  name: string;
  /** How many models it lists. */
  listed: number;
  /**
   * How many of them the catalogue is serving from it.
   *
   * A provider that lists a model another provider also lists does not get
   * credit for it. The higher-priority provider wins, so this number is
   * usually lower than the listed one, and the difference is the answer to
   * "why is my new provider not serving anything".
   */
  serving: number;
  /** Whether the provider answered at all. */
  reachable: boolean;
  /** Detailed reason why provider was not reached or failed */
  reason?: string;
}

/**
 * Builds the catalogue in the background when it has never been built.
 *
 * A fresh deployment would otherwise show an empty model list until somebody
 * remembered to press the sync button in the admin dashboard. The sync is
 * fired without awaiting it so a page render is not held up by two upstream
 * catalogue fetches, and concurrent callers collapse onto one run.
 *
 * The caller has already read the catalogue and found it empty, so this does
 * no count of its own. That keeps a cold catalogue read to a single query.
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

  bootstrapInFlight = (async () => {
    try {
      const result = await syncCatalog();
      invalidateCatalogCache();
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

type CatalogRows = Awaited<ReturnType<typeof fetchCatalogFromDb>>;
const CATALOG_CACHE_TTL_MS = 30_000;
let catalogCache: {
  enabled: { rows: CatalogRows; expiresAt: number } | null;
  all: { rows: CatalogRows; expiresAt: number } | null;
} = {
  enabled: null,
  all: null,
};

export function invalidateCatalogCache(): void {
  catalogCache = { enabled: null, all: null };
}

function enrichCatalogRow<
  T extends {
    slug: string;
    displayName: string;
    description: string | null;
    upstreamModel: string;
    vendor: string | null;
    group: string | null;
    kind: string | null;
    contextWindow: number;
    maxOutputTokens: number;
    inputPricePerMillion: number;
    outputPricePerMillion: number;
    isFree: boolean;
    capabilities: string | null;
  },
>(row: T): T {
  const known = lookupKnownModel(row.upstreamModel || row.slug);
  const explicitFree = /:free$/i.test(row.upstreamModel || '');
  let inputPricePerMillion = row.inputPricePerMillion;
  let outputPricePerMillion = row.outputPricePerMillion;
  let isFree = row.isFree;
  let contextWindowVal = row.contextWindow;
  let maxOutputTokensVal = row.maxOutputTokens;

  if (known?.isPaidCommercial && !explicitFree && inputPricePerMillion === 0 && outputPricePerMillion === 0) {
    inputPricePerMillion = known.inputPricePerMillion;
    outputPricePerMillion = known.outputPricePerMillion;
    isFree = false;
  }
  if (known && (contextWindowVal === 128000 || contextWindowVal <= 0)) {
    contextWindowVal = known.contextWindow;
  }
  if (known && (maxOutputTokensVal === 8192 || maxOutputTokensVal <= 0)) {
    maxOutputTokensVal = known.maxOutputTokens;
  }

  const description =
    row.description?.trim() ||
    cleanDescription(
      synthesizeModelDescription({
        rawId: row.upstreamModel || row.slug,
        displayName: row.displayName,
        vendor: row.vendor || 'Other',
        group: row.group || 'Other',
        kind: row.kind || 'chat',
        contextWindow: contextWindowVal,
        capabilities: (row.capabilities || '').split(',').map((c) => c.trim()).filter(Boolean),
      })
    );

  return {
    ...row,
    description,
    contextWindow: contextWindowVal,
    maxOutputTokens: maxOutputTokensVal,
    inputPricePerMillion,
    outputPricePerMillion,
    isFree,
  };
}

async function fetchCatalogFromDb(includeDisabled?: boolean) {
  const rows = await prisma.gatewayModel.findMany({
    where: includeDisabled ? {} : { isEnabled: true, provider: { isEnabled: true } },
    orderBy: [{ sortOrder: 'asc' }, { displayName: 'asc' }],
    include: {
      provider: {
        select: { name: true, displayName: true, type: true, isEnabled: true },
      },
    },
  });
  return rows.map(enrichCatalogRow);
}

/**
 * Marks a provider as unable to serve a published model.
 */
export async function markOfferingUnavailable(
  modelId: string,
  providerId: string
): Promise<void> {
  try {
    await prisma.gatewayOffering.updateMany({
      where: { modelId, providerId, isLive: true },
      data: { isLive: false },
    });
    invalidateCatalogCache();
  } catch {
    // Failing to tidy the catalogue must not fail the request.
  }
}

/** The published catalogue, joined with its provider. */
export async function listCatalog(options?: { includeDisabled?: boolean }) {
  const includeDisabled = Boolean(options?.includeDisabled);
  const isTest = Boolean(process.env.VITEST);

  if (!isTest) {
    const slot = includeDisabled ? catalogCache.all : catalogCache.enabled;
    if (slot && Date.now() < slot.expiresAt) {
      return slot.rows;
    }
  }

  const rows = await fetchCatalogFromDb(includeDisabled);

  if (!isTest && rows.length > 0) {
    const entry = { rows, expiresAt: Date.now() + CATALOG_CACHE_TTL_MS };
    if (includeDisabled) {
      catalogCache.all = entry;
    } else {
      catalogCache.enabled = entry;
    }
  } else if (!isTest) {
    // The catalogue is empty, so kick off a build without blocking the read.
    // The row fetch above already told us the table is empty, so this costs
    // no extra query.
    void bootstrapCatalogIfEmpty();
  }

  return rows;
}
/** One catalogue entry by its published slug. */
export async function getModelBySlug(slug: string) {
  const row = await prisma.gatewayModel.findUnique({
    where: { slug },
    include: {
      provider: {
        select: { name: true, displayName: true, type: true, apiUrl: true, apiKey: true, isEnabled: true },
      },
    },
  });
  return row ? enrichCatalogRow(row) : null;
}
