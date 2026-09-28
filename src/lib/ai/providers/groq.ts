import { BaseOpenAIProvider } from './base';
import { AI_CONFIG } from '../config';

export class GroqProvider extends BaseOpenAIProvider {
  public readonly name = AI_CONFIG.groq.name;
  public readonly model = AI_CONFIG.groq.model;
  protected readonly apiUrl = AI_CONFIG.groq.apiUrl;

  protected getApiKey(): string {
    return process.env.GROQ_API_KEY || AI_CONFIG.groq.apiKey;
  }

  public supportsTools(): boolean {
    return false;
  }
}
