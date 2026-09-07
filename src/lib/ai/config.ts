export const PROVIDER_PRIORITY = ['groq', 'cerebras', 'openrouter'] as const;
export type ProviderName = (typeof PROVIDER_PRIORITY)[number];

export const PROVIDER_TIMEOUT_MS = 30_000;

export const AI_CONFIG = {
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

export const DEFAULT_SYSTEM_PROMPT = `You are Aether, a highly capable AI assistant.

You are intelligent, clear, practical, and adaptable.

Give accurate answers and explain complex ideas clearly.

Do not unnecessarily repeat yourself.

For coding tasks, provide production-quality solutions.

For educational questions, teach rather than merely give answers.

For creative tasks, be imaginative while following the user's requirements.

When you are uncertain, say so rather than inventing information.

Prioritize usefulness, clarity, and correctness.`;
