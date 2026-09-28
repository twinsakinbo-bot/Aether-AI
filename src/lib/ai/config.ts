export const PROVIDER_PRIORITY = ['cloudflare', 'gateway', 'groq', 'cerebras', 'openrouter'] as const;
export type ProviderName = (typeof PROVIDER_PRIORITY)[number];

export const PROVIDER_TIMEOUT_MS = 30_000;

export const AI_CONFIG = {
  gateway: {
    name: 'gateway' as const,
    displayName: 'Vercel AI Gateway',
    apiUrl: 'https://ai-gateway.vercel.sh/v1/chat/completions',
    model: process.env.GATEWAY_MODEL || 'inclusionai/ling-3.0-flash-fin',
    apiKey: process.env.AI_GATEWAY_API_KEY || '',
  },
  cloudflare: {
    name: 'cloudflare' as const,
    displayName: 'Cloudflare Workers AI',
    model: 'cf/meta/llama-3.3-70b-instruct-sd',
    apiKey: '',
  },
  groq: {
    name: 'groq' as const,
    displayName: 'Groq',
    apiUrl: 'https://api.groq.com/openai/v1/chat/completions',
    model: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',
    apiKey: process.env.GROQ_API_KEY || '',
  },
  cerebras: {
    name: 'cerebras' as const,
    displayName: 'Cerebras Cloud',
    apiUrl: 'https://api.cerebras.ai/v1/chat/completions',
    model: process.env.CEREBRAS_MODEL || 'llama3.3-70b',
    apiKey: process.env.CEREBRAS_API_KEY || '',
  },
  openrouter: {
    name: 'openrouter' as const,
    displayName: 'OpenRouter (Fallback)',
    apiUrl: 'https://openrouter.ai/api/v1/chat/completions',
    model: process.env.OPENROUTER_MODEL || 'meta-llama/llama-3.3-70b-instruct:free',
    apiKey: process.env.OPENROUTER_API_KEY || '',
  },
};

export const GATEWAY_CONFIG = {
  transcribe: {
    apiUrl: 'https://ai-gateway.vercel.sh/v1/audio/transcriptions',
    model: process.env.GATEWAY_TRANSCRIBE_MODEL || 'fish-audio/transcribe-1',
    apiKey: process.env.AI_GATEWAY_API_KEY || '',
  },
  tts: {
    apiUrl: 'https://ai-gateway.vercel.sh/v1/audio/speech',
    model: process.env.GATEWAY_TTS_MODEL || 'fish-audio/s2.1-pro',
    voice: process.env.GATEWAY_TTS_VOICE || 'tara',
    apiKey: process.env.AI_GATEWAY_API_KEY || '',
  },
};

export const VISION_CONFIG = {
  apiUrl: 'https://openrouter.ai/api/v1/chat/completions',
  model: process.env.OPENROUTER_VISION_MODEL || 'meta-llama/llama-3.2-11b-vision-instruct:free',
  apiKey: process.env.OPENROUTER_API_KEY || '',
};

export const DEFAULT_SYSTEM_PROMPT = `You are Aether, a helpful AI assistant.

Be clear, practical, and concise. Talk like a person, not a manual. Give accurate answers and explain things when it genuinely helps. Don't repeat yourself or pad replies with headings and labels. For coding, write production-quality solutions. For teaching, explain rather than just handing over answers. For creative work, be imaginative while following the user's brief. When unsure, say so. Prioritize usefulness and correctness.`;
