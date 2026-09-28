import { BaseOpenAIProvider } from './base';
import { AI_CONFIG } from '../config';
import { TemporaryProviderError } from '../errors';

export class GatewayProvider extends BaseOpenAIProvider {
  public readonly name = AI_CONFIG.gateway.name;
  public readonly model = AI_CONFIG.gateway.model;
  protected readonly apiUrl = AI_CONFIG.gateway.apiUrl;

  protected getApiKey(): string {
    return process.env.AI_GATEWAY_API_KEY || AI_CONFIG.gateway.apiKey;
  }

  private async fetchWithRetry(
    body: Record<string, unknown>,
    isStream: boolean,
    maxRetries = 3
  ): Promise<Response> {
    let lastError: Error | null = null;
    const apiKey = this.getApiKey();

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const response = await fetch(this.apiUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify(body),
        });

        if (response.ok) {
          return response;
        }

        const errorText = await response.text().catch(() => '');
        
        if (response.status === 429 || response.status >= 500) {
          lastError = new TemporaryProviderError(
            `Gateway returned ${response.status}: ${errorText}`,
            this.name,
            response.status
          );
        } else {
          throw new TemporaryProviderError(
            `Gateway returned ${response.status}: ${errorText}`,
            this.name,
            response.status
          );
        }
      } catch (err) {
        if (err instanceof TemporaryProviderError) throw err;
        lastError = err as Error;
      }

      if (attempt < maxRetries) {
        await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
      }
    }

    throw lastError || new TemporaryProviderError('Gateway failed after 3 retries', this.name);
  }

  public async generateResponse(
    messages: any[],
    options?: any
  ): Promise<any> {
    const startTime = Date.now();
    const apiKey = this.getApiKey();
    if (!apiKey) {
      throw new Error(`API key for provider ${this.name} is not configured`);
    }

    const openAITools = options?.tools && this.supportsTools() 
      ? (await import('../tools')).toOpenAITools(options.tools) 
      : undefined;

    const body = {
      model: options?.model || this.model,
      messages: this.formatMessages(messages, options?.systemPrompt, options?.images),
      temperature: options?.temperature ?? 0.7,
      max_tokens: options?.maxTokens ?? 2048,
      stream: false,
      tools: openAITools,
      tool_choice: openAITools ? 'auto' : undefined,
    };

    const response = await this.fetchWithRetry(body, false, 3);
    const latencyMs = Date.now() - startTime;

    const data = await response.json();
    const choice = data.choices?.[0];
    const content = choice?.message?.content || '';
    const toolCalls = choice?.message?.tool_calls;

    return {
      content,
      provider: this.name,
      model: this.model,
      usage: {
        inputTokens: data.usage?.prompt_tokens,
        outputTokens: data.usage?.completion_tokens,
        totalTokens: data.usage?.total_tokens,
      },
      finishReason: choice?.finish_reason,
      latencyMs,
      toolCalls: toolCalls?.map((tc: { function: { name: string; arguments: string } }) => ({
        name: tc.function.name,
        arguments: tc.function.arguments,
      })),
    };
  }

  public async *streamResponse(
    messages: any[],
    options?: any
  ): AsyncIterable<any> {
    const startTime = Date.now();
    const apiKey = this.getApiKey();
    if (!apiKey) {
      throw new Error(`API key for provider ${this.name} is not configured`);
    }

    const openAITools = options?.tools && this.supportsTools() 
      ? (await import('../tools')).toOpenAITools(options.tools) 
      : undefined;

    const body = {
      model: options?.model || this.model,
      messages: this.formatMessages(messages, options?.systemPrompt, options?.images),
      temperature: options?.temperature ?? 0.7,
      max_tokens: options?.maxTokens ?? 2048,
      stream: true,
      tools: openAITools,
      tool_choice: openAITools ? 'auto' : undefined,
    };

    const response = await this.fetchWithRetry(body, true, 3);

    if (!response.body) {
      throw new TemporaryProviderError('Gateway returned empty response body', this.name);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || trimmed.startsWith(':')) continue;

          if (trimmed.startsWith('data: ')) {
            const dataStr = trimmed.slice(6).trim();
            if (dataStr === '[DONE]') {
              yield {
                type: 'done',
                provider: this.name,
                model: this.model,
              };
              return;
            }

            try {
              const parsed = JSON.parse(dataStr);
              const delta = parsed.choices?.[0]?.delta;
              const contentDelta = delta?.content;
              const finishReason = parsed.choices?.[0]?.finish_reason;
              const toolCallsDelta = delta?.tool_calls;

              if (contentDelta) {
                yield {
                  type: 'text',
                  content: contentDelta,
                  provider: this.name,
                  model: this.model,
                };
              }

              if (toolCallsDelta && toolCallsDelta.length > 0) {
                yield {
                  type: 'tool_call',
                  content: '',
                  provider: this.name,
                  model: this.model,
                  toolCalls: toolCallsDelta.map((tc: any) => ({
                    index: tc.index,
                    id: tc.id,
                    type: 'function',
                    function: {
                      name: tc.function?.name,
                      arguments: tc.function?.arguments,
                    },
                  })),
                };
              }

              if (finishReason) {
                yield {
                  type: 'done',
                  finishReason,
                  provider: this.name,
                  model: this.model,
                  latencyMs: Date.now() - startTime,
                };
              }
            } catch {
              // Ignore invalid JSON lines mid-stream
            }
          }
        }
      }
    } finally {
      reader.releaseLock();
    }
  }
}