import { canonicalSignature } from './catalog';

export interface ModelIntelligence {
  description: string;
  contextWindow: number;
  maxOutputTokens: number;
  inputPricePerMillion: number;
  outputPricePerMillion: number;
  isPaidCommercial: boolean;
  capabilities?: string[];
}

interface RuleEntry {
  match: RegExp;
  contextWindow: number;
  maxOutputTokens: number;
  inputPricePerMillion: number;
  outputPricePerMillion: number;
  isPaidCommercial: boolean;
  capabilities?: string[];
  description: string;
}

/**
 * Authoritative specifications, real context windows, real per-1M token pricing,
 * and technical descriptions for frontier and open-weight model families.
 */
const KNOWN_MODELS: RuleEntry[] = [
  // Anthropic Claude 4 / 3.7 / 3.5 / 3
  {
    match: /claude[-_.]?(4|3[-_.]?7|3[-_.]?5)?[-_.]?opus/i,
    contextWindow: 200_000,
    maxOutputTokens: 32_000,
    inputPricePerMillion: 15.0,
    outputPricePerMillion: 75.0,
    isPaidCommercial: true,
    capabilities: ['chat', 'vision', 'tools', 'reasoning'],
    description:
      'Anthropic flagship Claude Opus model engineered for deep multi-step reasoning, complex software architecture, research synthesis, and high-precision agentic tool execution over a 200K token context window.',
  },
  {
    match: /claude[-_.]?(4|3[-_.]?7)[-_.]?sonnet/i,
    contextWindow: 200_000,
    maxOutputTokens: 64_000,
    inputPricePerMillion: 3.0,
    outputPricePerMillion: 15.0,
    isPaidCommercial: true,
    capabilities: ['chat', 'vision', 'tools', 'reasoning'],
    description:
      'Anthropic hybrid-reasoning Claude Sonnet model combining fast responses with extended thinking, frontier code generation, vision analysis, and reliable multi-turn tool use across a 200K context window.',
  },
  {
    match: /claude[-_.]?sonnet[-_.]?4/i,
    contextWindow: 200_000,
    maxOutputTokens: 64_000,
    inputPricePerMillion: 3.0,
    outputPricePerMillion: 15.0,
    isPaidCommercial: true,
    capabilities: ['chat', 'vision', 'tools', 'reasoning'],
    description:
      'Anthropic Claude Sonnet 4 frontier model delivering state-of-the-art software engineering, autonomous agent workflows, visual understanding, and extended thinking over a 200K token context window.',
  },
  {
    match: /claude[-_.]?opus[-_.]?4/i,
    contextWindow: 200_000,
    maxOutputTokens: 32_000,
    inputPricePerMillion: 15.0,
    outputPricePerMillion: 75.0,
    isPaidCommercial: true,
    capabilities: ['chat', 'vision', 'tools', 'reasoning'],
    description:
      'Anthropic Claude Opus 4 flagship intelligence model built for long-horizon coding agents, complex scientific analysis, and deep reasoning across a 200K token context window.',
  },
  {
    match: /claude[-_.]?(3[-_.]?5|3)?[-_.]?sonnet/i,
    contextWindow: 200_000,
    maxOutputTokens: 8_192,
    inputPricePerMillion: 3.0,
    outputPricePerMillion: 15.0,
    isPaidCommercial: true,
    capabilities: ['chat', 'vision', 'tools'],
    description:
      'Anthropic Claude Sonnet model balancing frontier intelligence and high throughput for production code generation, visual document extraction, and structured tool calling with a 200K context window.',
  },
  {
    match: /claude[-_.]?(4|3[-_.]?7|3[-_.]?5|3)?[-_.]?haiku/i,
    contextWindow: 200_000,
    maxOutputTokens: 8_192,
    inputPricePerMillion: 0.8,
    outputPricePerMillion: 4.0,
    isPaidCommercial: true,
    capabilities: ['chat', 'vision', 'tools'],
    description:
      'Anthropic high-speed Claude Haiku model optimized for low-latency interactive assistants, real-time classification, code completions, and tool calling across a 200K token context window.',
  },
  {
    match: /claude/i,
    contextWindow: 200_000,
    maxOutputTokens: 16_384,
    inputPricePerMillion: 3.0,
    outputPricePerMillion: 15.0,
    isPaidCommercial: true,
    capabilities: ['chat', 'vision', 'tools'],
    description:
      'Anthropic Claude large language model featuring a 200K token context window, strong instruction following, code synthesis, and structured tool calling.',
  },

  // OpenAI GPT-5 / GPT-4.1 / GPT-4o / o-series
  {
    match: /gpt[-_.]?5[-_.]?(mini|nano)/i,
    contextWindow: 400_000,
    maxOutputTokens: 32_768,
    inputPricePerMillion: 0.25,
    outputPricePerMillion: 2.0,
    isPaidCommercial: true,
    capabilities: ['chat', 'vision', 'tools', 'reasoning'],
    description:
      'OpenAI compact next-generation model offering low-latency reasoning, multimodal vision, and structured function calling over a 400K context window.',
  },
  {
    match: /gpt[-_.]?5/i,
    contextWindow: 400_000,
    maxOutputTokens: 65_536,
    inputPricePerMillion: 1.25,
    outputPricePerMillion: 10.0,
    isPaidCommercial: true,
    capabilities: ['chat', 'vision', 'tools', 'reasoning'],
    description:
      'OpenAI flagship GPT-5 multimodal reasoning and coding model with unified chain-of-thought, high-reliability tool orchestration, and a 400K token context window.',
  },
  {
    match: /gpt[-_.]?4[-_.]?1[-_.]?mini/i,
    contextWindow: 1_000_000,
    maxOutputTokens: 32_768,
    inputPricePerMillion: 0.4,
    outputPricePerMillion: 1.6,
    isPaidCommercial: true,
    capabilities: ['chat', 'vision', 'tools'],
    description:
      'OpenAI GPT-4.1 Mini featuring a 1M token context window, fast instruction following, multimodal image understanding, and accurate tool calling.',
  },
  {
    match: /gpt[-_.]?4[-_.]?1[-_.]?nano/i,
    contextWindow: 1_000_000,
    maxOutputTokens: 16_384,
    inputPricePerMillion: 0.1,
    outputPricePerMillion: 0.4,
    isPaidCommercial: true,
    capabilities: ['chat', 'vision', 'tools'],
    description:
      'OpenAI ultra-low-latency GPT-4.1 Nano model with a 1M token context window designed for high-volume extraction, routing, and real-time completions.',
  },
  {
    match: /gpt[-_.]?4[-_.]?1/i,
    contextWindow: 1_000_000,
    maxOutputTokens: 32_768,
    inputPricePerMillion: 2.0,
    outputPricePerMillion: 8.0,
    isPaidCommercial: true,
    capabilities: ['chat', 'vision', 'tools'],
    description:
      'OpenAI GPT-4.1 flagship model engineered for long-context software engineering, precise diff generation, and multi-tool agent workflows up to 1M tokens.',
  },
  {
    match: /gpt[-_.]?4o[-_.]?mini/i,
    contextWindow: 128_000,
    maxOutputTokens: 16_384,
    inputPricePerMillion: 0.15,
    outputPricePerMillion: 0.6,
    isPaidCommercial: true,
    capabilities: ['chat', 'vision', 'tools'],
    description:
      'OpenAI cost-efficient multimodal GPT-4o Mini supporting text and vision inputs, structured JSON outputs, and parallel function calling over a 128K context window.',
  },
  {
    match: /gpt[-_.]?4o/i,
    contextWindow: 128_000,
    maxOutputTokens: 16_384,
    inputPricePerMillion: 2.5,
    outputPricePerMillion: 10.0,
    isPaidCommercial: true,
    capabilities: ['chat', 'vision', 'tools'],
    description:
      'OpenAI omni-modal GPT-4o model combining frontier text intelligence, native visual comprehension, and fast streaming tool use with a 128K context window.',
  },
  {
    match: /(^|[-_/])(o3|o4)[-_.]?mini/i,
    contextWindow: 200_000,
    maxOutputTokens: 100_000,
    inputPricePerMillion: 1.1,
    outputPricePerMillion: 4.4,
    isPaidCommercial: true,
    capabilities: ['chat', 'tools', 'reasoning'],
    description:
      'OpenAI fast reasoning model optimized for STEM, competitive programming, mathematical proofs, and structured tool calling over a 200K context window.',
  },
  {
    match: /(^|[-_/])(o1|o3)([-_.]|$)/i,
    contextWindow: 200_000,
    maxOutputTokens: 100_000,
    inputPricePerMillion: 10.0,
    outputPricePerMillion: 40.0,
    isPaidCommercial: true,
    capabilities: ['chat', 'vision', 'tools', 'reasoning'],
    description:
      'OpenAI frontier deliberative reasoning model that performs internal chain-of-thought verification before answering complex coding, math, and scientific problems.',
  },

  // Google Gemini & Gemma
  {
    match: /gemini[-_.]?(2[-_.]?[0-9]|3[-_.]?[0-9]|4)[-_.]?pro/i,
    contextWindow: 1_048_576,
    maxOutputTokens: 65_536,
    inputPricePerMillion: 1.25,
    outputPricePerMillion: 10.0,
    isPaidCommercial: true,
    capabilities: ['chat', 'vision', 'tools', 'reasoning'],
    description:
      'Google DeepMind flagship Gemini Pro thinking model with a 1M+ token context window for whole-repository code analysis, multimodal reasoning, and agentic tool use.',
  },
  {
    match: /gemini[-_.]?(2[-_.]?[0-9]|3[-_.]?[0-9]|4)[-_.]?flash/i,
    contextWindow: 1_048_576,
    maxOutputTokens: 65_536,
    inputPricePerMillion: 0.15,
    outputPricePerMillion: 0.6,
    isPaidCommercial: false,
    capabilities: ['chat', 'vision', 'tools', 'reasoning'],
    description:
      'Google high-throughput multimodal Gemini Flash model featuring a 1M token context window, low time-to-first-token, configurable thinking budgets, and native tool calling.',
  },
  {
    match: /gemma/i,
    contextWindow: 131_072,
    maxOutputTokens: 8192,
    inputPricePerMillion: 0.05,
    outputPricePerMillion: 0.1,
    isPaidCommercial: false,
    capabilities: ['chat', 'tools'],
    description:
      'Google lightweight open model family optimized for fast text generation, reasoning, and code assistance.',
  },
  {
    match: /antigravity/i,
    contextWindow: 262_144,
    maxOutputTokens: 16_384,
    inputPricePerMillion: 0.2,
    outputPricePerMillion: 0.8,
    isPaidCommercial: false,
    capabilities: ['chat', 'tools', 'reasoning'],
    description:
      'Google agentic reasoning model tuned for advanced autonomous programming and multistep agent workflows.',
  },
  {
    match: /gemini/i,
    contextWindow: 1_000_000,
    maxOutputTokens: 32_768,
    inputPricePerMillion: 0.5,
    outputPricePerMillion: 1.5,
    isPaidCommercial: false,
    capabilities: ['chat', 'vision', 'tools'],
    description:
      'Google DeepMind multimodal Gemini model supporting long-context text, code, and visual reasoning up to 1M tokens.',
  },

  // DeepSeek R1 / V3
  {
    match: /deepseek[-_.]?r1/i,
    contextWindow: 128_000,
    maxOutputTokens: 32_768,
    inputPricePerMillion: 0.55,
    outputPricePerMillion: 2.19,
    isPaidCommercial: false,
    capabilities: ['chat', 'reasoning'],
    description:
      'DeepSeek R1 reinforcement-learning reasoning model delivering frontier performance on mathematics, algorithm design, and logical deduction over a 128K context window.',
  },
  {
    match: /deepseek[-_.]?(v3|chat|coder)/i,
    contextWindow: 128_000,
    maxOutputTokens: 16_384,
    inputPricePerMillion: 0.27,
    outputPricePerMillion: 1.1,
    isPaidCommercial: false,
    capabilities: ['chat', 'tools'],
    description:
      'DeepSeek V3 671B Mixture-of-Experts language model (37B active parameters) built for fast code synthesis, multilingual chat, and structured tool calling across 128K tokens.',
  },

  // Meta Llama 4 / 3.3 / 3.1
  {
    match: /llama[-_.]?4[-_.]?(maverick|scout)/i,
    contextWindow: 256_000,
    maxOutputTokens: 16_384,
    inputPricePerMillion: 0.2,
    outputPricePerMillion: 0.6,
    isPaidCommercial: false,
    capabilities: ['chat', 'vision', 'tools'],
    description:
      'Meta natively multimodal Llama 4 Mixture-of-Experts model supporting visual understanding, long-context retrieval, and low-latency tool execution.',
  },
  {
    match: /llama[-_.]?3[-_.]?3[-_.]?70b/i,
    contextWindow: 131_072,
    maxOutputTokens: 16_384,
    inputPricePerMillion: 0.59,
    outputPricePerMillion: 0.79,
    isPaidCommercial: false,
    capabilities: ['chat', 'tools'],
    description:
      'Meta Llama 3.3 70B Instruct open-weight model delivering 405B-class quality in code generation, multilingual dialogue, and function calling over a 128K context window.',
  },
  {
    match: /llama[-_.]?3[-_.]?1[-_.]?8b/i,
    contextWindow: 131_072,
    maxOutputTokens: 8_192,
    inputPricePerMillion: 0.05,
    outputPricePerMillion: 0.08,
    isPaidCommercial: false,
    capabilities: ['chat', 'tools'],
    description:
      'Meta compact Llama 3.1 8B Instruct model engineered for ultra-fast streaming chat, classification, and lightweight agentic tasks with a 128K context window.',
  },

  // Alibaba Qwen / QwQ
  {
    match: /qwq[-_.]?32b/i,
    contextWindow: 131_072,
    maxOutputTokens: 32_768,
    inputPricePerMillion: 0.15,
    outputPricePerMillion: 0.4,
    isPaidCommercial: false,
    capabilities: ['chat', 'reasoning', 'tools'],
    description:
      'Alibaba QwQ 32B reasoning model trained with reinforcement learning for step-by-step mathematical problem solving, coding, and agentic tool use over 128K tokens.',
  },
  {
    match: /qwen.*coder/i,
    contextWindow: 131_072,
    maxOutputTokens: 16_384,
    inputPricePerMillion: 0.2,
    outputPricePerMillion: 0.6,
    isPaidCommercial: false,
    capabilities: ['chat', 'tools'],
    description:
      'Alibaba Qwen Coder specialized software engineering model trained on 5.5T code tokens for multi-language code generation, debugging, and repository-level refactoring.',
  },
  {
    match: /qwen.*vl/i,
    contextWindow: 128_000,
    maxOutputTokens: 8_192,
    inputPricePerMillion: 0.2,
    outputPricePerMillion: 0.6,
    isPaidCommercial: false,
    capabilities: ['chat', 'vision', 'tools'],
    description:
      'Alibaba Qwen Vision-Language model capable of high-resolution OCR, chart and diagram analysis, UI inspection, and multimodal conversation.',
  },

  // xAI Grok
  {
    match: /grok[-_.]?(3|4)/i,
    contextWindow: 131_072,
    maxOutputTokens: 32_768,
    inputPricePerMillion: 3.0,
    outputPricePerMillion: 15.0,
    isPaidCommercial: true,
    capabilities: ['chat', 'tools', 'reasoning'],
    description:
      'xAI Grok flagship model engineered for deep analytical reasoning, code synthesis, and structured tool calling across a 128K token context window.',
  },

  // Mistral / Codestral / Pixtral
  {
    match: /mistral[-_.]?large/i,
    contextWindow: 128_000,
    maxOutputTokens: 16_384,
    inputPricePerMillion: 2.0,
    outputPricePerMillion: 6.0,
    isPaidCommercial: true,
    capabilities: ['chat', 'tools'],
    description:
      'Mistral Large flagship multilingual model designed for complex reasoning, precise instruction following, and native function calling over a 128K context window.',
  },
  {
    match: /codestral/i,
    contextWindow: 256_000,
    maxOutputTokens: 16_384,
    inputPricePerMillion: 0.3,
    outputPricePerMillion: 0.9,
    isPaidCommercial: false,
    capabilities: ['chat', 'tools'],
    description:
      'Mistral Codestral 256K context code model supporting 80+ programming languages for low-latency fill-in-the-middle, test generation, and refactoring.',
  },
];

interface PublicModelEntry {
  description: string | null;
  contextWindow: number | null;
  maxOutputTokens: number | null;
  inputPricePerMillion: number | null;
  outputPricePerMillion: number | null;
}

let publicDirectoryCache: { at: number; map: Map<string, PublicModelEntry> } | null = null;
const PUBLIC_DIRECTORY_TTL_MS = 30 * 60 * 1000; // 30 minutes

/**
 * Online lookup against the public OpenRouter model metadata index.
 * Used during live catalogue syncs to fill in missing descriptions, context
 * windows, and pricing when an upstream provider's `/v1/models` omits them.
 */
export async function fetchPublicModelMetadata(): Promise<Map<string, PublicModelEntry>> {
  if (process.env.VITEST) {
    return new Map();
  }
  if (publicDirectoryCache && Date.now() - publicDirectoryCache.at < PUBLIC_DIRECTORY_TTL_MS) {
    return publicDirectoryCache.map;
  }

  const map = new Map<string, PublicModelEntry>();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);

  try {
    const res = await fetch('https://openrouter.ai/api/v1/models', {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (res.ok) {
      const json = (await res.json()) as {
        data?: Array<{
          id?: string;
          description?: string;
          context_length?: number;
          top_provider?: { context_length?: number; max_completion_tokens?: number };
          pricing?: { prompt?: string; completion?: string };
        }>;
      };
      for (const item of json.data || []) {
        if (!item?.id) continue;
        // Skip `:free` variants when building the reference price map so paid models retain real pricing
        const isFreeVariant = item.id.toLowerCase().endsWith(':free');
        const sig = canonicalSignature(item.id);
        if (!sig) continue;

        const promptPerToken = Number.parseFloat(item.pricing?.prompt || '0');
        const completionPerToken = Number.parseFloat(item.pricing?.completion || '0');
        const inPrice =
          Number.isFinite(promptPerToken) && promptPerToken > 0
            ? Number((promptPerToken * 1_000_000).toFixed(4))
            : null;
        const outPrice =
          Number.isFinite(completionPerToken) && completionPerToken > 0
            ? Number((completionPerToken * 1_000_000).toFixed(4))
            : null;

        const existing = map.get(sig);
        if (existing && isFreeVariant) continue;

        map.set(sig, {
          description: item.description?.trim() || existing?.description || null,
          contextWindow:
            item.context_length || item.top_provider?.context_length || existing?.contextWindow || null,
          maxOutputTokens:
            item.top_provider?.max_completion_tokens || existing?.maxOutputTokens || null,
          inputPricePerMillion: inPrice ?? existing?.inputPricePerMillion ?? null,
          outputPricePerMillion: outPrice ?? existing?.outputPricePerMillion ?? null,
        });
      }
      publicDirectoryCache = { at: Date.now(), map };
    }
  } catch {
    // Non-fatal: built-in intelligence table still covers all major families.
  } finally {
    clearTimeout(timeout);
  }

  return map;
}

/**
 * Look up known model intelligence from our built-in rule table.
 */
export function lookupKnownModel(rawId: string): RuleEntry | null {
  const id = (rawId || '').toLowerCase();
  for (const rule of KNOWN_MODELS) {
    if (rule.match.test(id)) {
      return rule;
    }
  }
  return null;
}

/**
 * Generates an accurate, informative technical description for any model when
 * the upstream provider's `/v1/models` endpoint omits `description`.
 */
export function synthesizeModelDescription(params: {
  rawId: string;
  displayName: string;
  vendor: string;
  group: string;
  kind: string;
  contextWindow: number;
  capabilities: string[];
}): string {
  const known = lookupKnownModel(params.rawId);
  if (known) return known.description;

  const maker = params.vendor && params.vendor !== 'Unknown' ? `${params.vendor} ` : '';
  const ctxLabel =
    params.contextWindow >= 1_000_000
      ? `${Number((params.contextWindow / 1_000_000).toFixed(1))}M`
      : `${Math.round(params.contextWindow / 1_000)}K`;

  if (params.kind === 'image') {
    return `${maker}${params.displayName} text-to-image synthesis model routed through the Aether gateway for high-resolution visual generation.`;
  }
  if (params.kind === 'video') {
    return `${maker}${params.displayName} video generation model supporting text-to-video synthesis via the Aether media pipeline.`;
  }
  if (params.kind === 'audio') {
    if (params.capabilities.includes('transcription')) {
      return `${maker}${params.displayName} automatic speech recognition (ASR) model for fast, multilingual audio transcription.`;
    }
    return `${maker}${params.displayName} neural text-to-speech (TTS) model for natural, low-latency voice synthesis.`;
  }

  const traits: string[] = ['streaming chat completions'];
  if (params.capabilities.includes('reasoning')) traits.push('multi-step chain-of-thought reasoning');
  if (params.capabilities.includes('vision')) traits.push('multimodal visual understanding');
  if (params.capabilities.includes('tools')) traits.push('structured function and tool calling');

  return `${maker}${params.displayName} (${params.group} family) supporting ${traits.join(', ')} across a ${ctxLabel} token context window.`;
}
