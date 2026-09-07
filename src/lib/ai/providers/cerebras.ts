import { BaseOpenAIProvider } from './base';
import { AI_CONFIG } from '../config';

export class CerebrasProvider extends BaseOpenAIProvider {
  public readonly name = AI_CONFIG.cerebras.name;
  public readonly model = AI_CONFIG.cerebras.model;
  protected readonly apiUrl = AI_CONFIG.cerebras.apiUrl;

  protected getApiKey(): string {
    return process.env.CEREBRAS_API_KEY || AI_CONFIG.cerebras.apiKey;
  }
}
