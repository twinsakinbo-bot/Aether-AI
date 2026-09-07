import { AIProvider, AIResponse, AIStreamChunk, GenerationOptions, Message } from '../types';
import { PermanentProviderError, TemporaryProviderError } from '../errors';

export abstract class BaseOpenAIProvider implements AIProvider {
  public abstract readonly name: string;
  public abstract readonly model: string;
  protected abstract readonly apiUrl: string;
  protected abstract getApiKey(): string;

  public isAvailable(): boolean {
    return Boolean(this.getApiKey() && this.getApiKey().trim().length > 0);
  }

  protected getExtraHeaders(): Record<string, string> {
    return {};
  }

  protected formatMessages(messages: Message[], systemPrompt?: string) {
    const formatted = [];
    if (systemPrompt) {
      formatted.push({ role: 'system', content: systemPrompt });
    }
    for (const msg of messages) {
      formatted.push({
        role: msg.role,
        content: msg.content,
      });
    }
    return formatted;
  }

  public async generateResponse(
    messages: Message[],
    options?: GenerationOptions
  ): Promise<AIResponse> {
    const startTime = Date.now();
    const apiKey = this.getApiKey();
    if (!apiKey) {
      throw new PermanentProviderError(
        `API key for provider ${this.name} is not configured`,
        this.name,
        401
      );
    }

    const controller = new AbortController();
    const timeoutMs = options?.timeoutMs || 30_000;
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(this.apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
          ...this.getExtraHeaders(),
        },
        body: JSON.stringify({
          model: this.model,
          messages: this.formatMessages(messages, options?.systemPrompt),
          temperature: options?.temperature ?? 0.7,
          max_tokens: options?.maxTokens ?? 2048,
          stream: false,
        }),
        signal: options?.signal ? options.signal : controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        const errorText = await response.text().catch(() => '');
        if (response.status === 429 || response.status >= 500) {
          throw new TemporaryProviderError(
            `Provider ${this.name} returned status ${response.status}: ${errorText}`,
            this.name,
            response.status
          );
        } else {
          throw new PermanentProviderError(
            `Provider ${this.name} returned status ${response.status}: ${errorText}`,
            this.name,
            response.status
          );
        }
      }

      const data = await response.json();
      const choice = data.choices?.[0];
      const content = choice?.message?.content || '';
      const latencyMs = Date.now() - startTime;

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
      };
    } catch (err: unknown) {
      clearTimeout(timeoutId);
      if (err instanceof PermanentProviderError || err instanceof TemporaryProviderError) {
        throw err;
      }
      const error = err as Error;
      if (error.name === 'AbortError') {
        throw new TemporaryProviderError(
          `Request to provider ${this.name} timed out after ${timeoutMs}ms`,
          this.name,
          408
        );
      }
      throw new TemporaryProviderError(
        `Failed to reach provider ${this.name}: ${error.message}`,
        this.name
      );
    }
  }

  public async *streamResponse(
    messages: Message[],
    options?: GenerationOptions
  ): AsyncIterable<AIStreamChunk> {
    const apiKey = this.getApiKey();
    if (!apiKey) {
      throw new PermanentProviderError(
        `API key for provider ${this.name} is not configured`,
        this.name,
        401
      );
    }

    const controller = new AbortController();
    const timeoutMs = options?.timeoutMs || 30_000;
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    let response: Response;
    try {
      response = await fetch(this.apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
          ...this.getExtraHeaders(),
        },
        body: JSON.stringify({
          model: this.model,
          messages: this.formatMessages(messages, options?.systemPrompt),
          temperature: options?.temperature ?? 0.7,
          max_tokens: options?.maxTokens ?? 2048,
          stream: true,
        }),
        signal: options?.signal ? options.signal : controller.signal,
      });
    } catch (err: unknown) {
      clearTimeout(timeoutId);
      const error = err as Error;
      if (error.name === 'AbortError') {
        throw new TemporaryProviderError(
          `Streaming connection to ${this.name} timed out after ${timeoutMs}ms`,
          this.name,
          408
        );
      }
      throw new TemporaryProviderError(
        `Failed to initiate stream with ${this.name}: ${error.message}`,
        this.name
      );
    }

    clearTimeout(timeoutId);

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      if (response.status === 429 || response.status >= 500) {
        throw new TemporaryProviderError(
          `Provider ${this.name} stream error ${response.status}: ${errorText}`,
          this.name,
          response.status
        );
      } else {
        throw new PermanentProviderError(
          `Provider ${this.name} stream error ${response.status}: ${errorText}`,
          this.name,
          response.status
        );
      }
    }

    if (!response.body) {
      throw new TemporaryProviderError(
        `Provider ${this.name} returned empty response body`,
        this.name
      );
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
              const contentDelta = parsed.choices?.[0]?.delta?.content;
              const finishReason = parsed.choices?.[0]?.finish_reason;

              if (contentDelta) {
                yield {
                  type: 'text',
                  content: contentDelta,
                  provider: this.name,
                  model: this.model,
                };
              }

              if (finishReason) {
                yield {
                  type: 'done',
                  finishReason,
                  provider: this.name,
                  model: this.model,
                };
              }
            } catch {
              // Ignore invalid JSON lines mid-stream
            }
          }
        }
      }
    } catch (err: unknown) {
      const error = err as Error;
      throw new TemporaryProviderError(
        `Stream read error from ${this.name}: ${error.message}`,
        this.name
      );
    } finally {
      reader.releaseLock();
    }
  }
}
