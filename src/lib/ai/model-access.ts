export interface ChatModelCandidate {
  id: string;
  planRequired: 'free' | 'pro' | 'team';
}

export const FREE_CHAT_MODELS = [
  'inclusionai/ling-3.0-flash-fin',
  'inclusionai/ling-3.0-flash-sante',
  'poolside/laguna-s-2.1-free',
];

export const PRO_CHAT_MODELS = [
  'openai/gpt-4o',
  'openai/gpt-4o-mini',
  'openai/gpt-5-mini',
  'anthropic/claude-sonnet-5',
  'anthropic/claude-haiku-4.5',
  'google/gemini-2.5-flash',
  'google/gemini-2.5-pro',
  'meta/llama-4-maverick',
  'deepseek/deepseek-v3.2',
];

export const FREE_TRANSCRIBE_MODELS = ['fish-audio/transcribe-1', 'openai/whisper-1'];
export const FREE_SPEECH_MODELS = ['fish-audio/s1', 'fish-audio/s2-pro', 'fish-audio/s2.1-pro'];

export const CHAT_MODEL_CANDIDATES: ChatModelCandidate[] = [
  ...FREE_CHAT_MODELS.map((id) => ({ id, planRequired: 'free' as const })),
  ...PRO_CHAT_MODELS.map((id) => ({ id, planRequired: 'pro' as const })),
];

const PLAN_RANK: Record<string, number> = { free: 0, pro: 1, team: 2 };

export function isFreeModel(modelId: string): boolean {
  return FREE_CHAT_MODELS.includes(modelId) || modelId.endsWith('-free');
}

export function requiredPlanForModel(modelId: string): 'free' | 'pro' {
  return isFreeModel(modelId) ? 'free' : 'pro';
}

export function planRank(plan: string): number {
  return PLAN_RANK[plan] ?? 0;
}

export function canUseModel(plan: string, modelId: string): boolean {
  const required = requiredPlanForModel(modelId);
  return planRank(plan) >= planRank(required);
}

export function modelDisplayName(modelId: string): string {
  const parts = modelId.split('/');
  return parts[parts.length - 1] || modelId;
}

export function modelProvider(modelId: string): string {
  return modelId.split('/')[0] || '';
}