import { BaseOpenAIProvider } from './base';
import { AIProvider, AIResponse, AIStreamChunk, GenerationOptions, Message } from '../types';

/**
 * A provider backed by a row in the `Provider` database table.
 *
 * Supports two implementation types:
 *   - "openai-compatible": any OpenAI-shaped chat/completions endpoint
 *   - "vercel-gateway": the Vercel AI Gateway endpoint
 *
 * All fields (name, model, apiUrl, apiKey, priority, enabled flag) come from
 * the database so new providers can be added through the admin dashboard
 * without redeploying.
 */
export class DynamicProvider extends BaseOpenAIProvider implements AIProvider {
  public readonly name: string;
  public readonly model: string;
  protected readonly apiUrl: string;
  private readonly apiKey: string;
  private readonly type: string;

  constructor({
    name,
    model,
    apiUrl,
    apiKey,
    type = 'openai-compatible',
  }: {
    name: string;
    model: string;
    apiUrl?: string;
    apiKey?: string;
    type?: string;
  }) {
    super();
    this.name = name;
    this.model = model;
    this.apiUrl = apiUrl || 'https://api.openai.com/v1/chat/completions';
    this.apiKey = apiKey || '';
    this.type = type;
  }

  public isAvailable(): boolean {
    return Boolean(this.apiKey && this.apiKey.trim().length > 0);
  }

  protected getApiKey(): string {
    return this.apiKey;
  }

  protected getExtraHeaders(): Record<string, string> {
    // Vercel AI Gateway expects an x-vercel-ai-gateway-url header when routing
    // through a specific gateway config. For openai-compatible providers we
    // send nothing extra.
    if (this.type === 'vercel-gateway') {
      return {};
    }
    return {};
  }

  // Override to expose the type for the router / admin UI
  public getType(): string {
    return this.type;
  }

  // Keep the public API surface consistent with BaseOpenAIProvider
  public async generateResponse(
    messages: Message[],
    options?: GenerationOptions
  ): Promise<AIResponse> {
    return super.generateResponse(messages, options);
  }

  public async *streamResponse(
    messages: Message[],
    options?: GenerationOptions
  ): AsyncIterable<AIStreamChunk> {
    yield* super.streamResponse(messages, options);
  }
}
