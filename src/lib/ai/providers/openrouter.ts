import { BaseOpenAIProvider } from './base';
import { AI_CONFIG } from '../config';

export class OpenRouterProvider extends BaseOpenAIProvider {
  public readonly name = AI_CONFIG.openrouter.name;
  public readonly model = AI_CONFIG.openrouter.model;
  protected readonly apiUrl = AI_CONFIG.openrouter.apiUrl;

  protected getApiKey(): string {
    return process.env.OPENROUTER_API_KEY || AI_CONFIG.openrouter.apiKey;
  }

  protected override getExtraHeaders(): Record<string, string> {
    return {
      'HTTP-Referer': 'https://aether-ai.app',
      'X-Title': 'Aether AI Assistant',
    };
  }
}
