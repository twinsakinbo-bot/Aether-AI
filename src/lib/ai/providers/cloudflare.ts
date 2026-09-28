import { AIProvider, AIResponse, AIStreamChunk, GenerationOptions, Message } from '../types';
import { PermanentProviderError, TemporaryProviderError } from '../errors';

interface CFResponse {
  response?: string;
  error?: string;
}

export class CloudflareProvider implements AIProvider {
  public readonly name = 'cloudflare';
  public readonly model = 'cf/meta/llama-3.3-70b-instruct-sd';
  private readonly apiUrl = 'https://aerolearn-ai.twinsakinbo.workers.dev/';

  public isAvailable(): boolean {
    return true;
  }

  public supportsTools(): boolean {
    return false;
  }

  private buildPrompt(messages: Message[], systemPrompt?: string): string {
    const parts: string[] = [];
    if (systemPrompt) parts.push(systemPrompt);
    for (const msg of messages) {
      if (msg.role === 'user') parts.push(msg.content);
      else if (msg.role === 'assistant') parts.push(msg.content);
    }
    return parts.join('\n\n');
  }

  public async generateResponse(
    messages: Message[],
    options?: GenerationOptions
  ): Promise<AIResponse> {
    const startTime = Date.now();
    const prompt = this.buildPrompt(messages, options?.systemPrompt);

    const response = await this.fetchWithRetry(prompt, 3);
    
    const latencyMs = Date.now() - startTime;
    
    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      throw new TemporaryProviderError(
        `Cloudflare worker returned ${response.status}: ${errorText}`,
        this.name,
        response.status
      );
    }

    const data: CFResponse = await response.json();
    const content = data.response || data.error || '';

    return {
      content,
      provider: this.name,
      model: this.model,
      usage: undefined,
      finishReason: 'stop',
      latencyMs,
      toolCalls: [],
    };
  }

  public async *streamResponse(
    messages: Message[],
    options?: GenerationOptions
  ): AsyncIterable<AIStreamChunk> {
    const startTime = Date.now();
    const prompt = this.buildPrompt(messages, options?.systemPrompt);

    const response = await this.fetchWithRetry(prompt, 3);

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      throw new TemporaryProviderError(
        `Cloudflare worker returned ${response.status}: ${errorText}`,
        this.name,
        response.status
      );
    }

    if (!response.body) {
      throw new TemporaryProviderError('Cloudflare worker returned empty body', this.name);
    }

    const data: CFResponse = await response.json();
    const content = data.response || data.error || '';
    const latencyMs = Date.now() - startTime;

    if (content) {
      yield {
        type: 'text',
        content,
        provider: this.name,
        model: this.model,
      };
    }

    yield {
      type: 'done',
      finishReason: 'stop',
      provider: this.name,
      model: this.model,
      latencyMs,
    };
  }

  private async fetchWithRetry(prompt: string, maxRetries: number): Promise<Response> {
    let lastError: Error | null = null;
    
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const response = await fetch(this.apiUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ prompt }),
        });

        if (response.ok) {
          return response;
        }

        const errorText = await response.text().catch(() => '');
        
        if (response.status === 429 || response.status >= 500) {
          lastError = new TemporaryProviderError(
            `Cloudflare worker returned ${response.status}: ${errorText}`,
            this.name,
            response.status
          );
        } else {
          throw new PermanentProviderError(
            `Cloudflare worker returned ${response.status}: ${errorText}`,
            this.name,
            response.status
          );
        }
      } catch (err) {
        lastError = err as Error;
      }

      if (attempt < maxRetries) {
        await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
      }
    }

    throw lastError || new TemporaryProviderError('Cloudflare worker failed after retries', this.name);
  }
}