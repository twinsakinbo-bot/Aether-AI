import { AIProvider, AIResponse, AIStreamChunk, GenerationOptions, Message } from '../types';
import { PermanentProviderError, TemporaryProviderError, isFailoverStatus } from '../errors';
import { toOpenAITools } from '../tool-schema';

/**
 * The text of an answer, wherever the provider put it.
 *
 * A reasoning model writes its answer into a reasoning field and leaves the
 * content empty. Returning the empty string would hand the caller a reply
 * with nothing in it, so the reasoning is used when there is nothing else.
 */
function readContent(message: Record<string, unknown> | undefined): string {
  if (!message) return '';
  const content = message.content;
  if (typeof content === 'string' && content.trim()) return content;

  for (const field of ['reasoning_content', 'reasoning']) {
    const value = message[field];
    if (typeof value === 'string' && value.trim()) return value;
  }
  return typeof content === 'string' ? content : '';
}

/**
 * The text of one streamed chunk.
 */
function readDeltaContent(delta: Record<string, unknown> | undefined): string {
  if (!delta) return '';
  const content = delta.content;
  return typeof content === 'string' ? content : '';
}

function readDeltaReasoning(delta: Record<string, unknown> | undefined): string {
  if (!delta) return '';
  for (const field of ['reasoning_content', 'reasoning']) {
    const value = delta[field];
    if (typeof value === 'string' && value) return value;
  }
  return '';
}

export abstract class BaseOpenAIProvider implements AIProvider {
  public abstract readonly name: string;
  public abstract readonly model: string;
  protected abstract readonly apiUrl: string;
  protected abstract getApiKey(): string;

  public supportsTools(): boolean {
    return true;
  }

  public isAvailable(): boolean {
    return Boolean(this.getApiKey() && this.getApiKey().trim().length > 0);
  }

  protected getExtraHeaders(): Record<string, string> {
    return {};
  }

  protected formatMessages(messages: Message[], systemPrompt?: string, images?: string[]) {
    const formatted: Array<Record<string, unknown>> = [];
    const hasSystemAlready = messages.some(
      (m) => m.role === 'system' && m.content === systemPrompt
    );
    if (systemPrompt && !hasSystemAlready) {
      formatted.push({ role: 'system', content: systemPrompt });
    }

    const lastUserIndex = messages.map((m) => m.role).lastIndexOf('user');

    messages.forEach((msg, idx) => {
      const base: Record<string, unknown> = { role: msg.role };
      
      if (idx === lastUserIndex && images && images.length > 0) {
        const parts: Array<Record<string, unknown>> = [{ type: 'text', text: msg.content }];
        for (const dataUrl of images) {
          parts.push({ type: 'image_url', image_url: { url: dataUrl } });
        }
        base.content = parts;
      } else {
        base.content = msg.content;
      }

      if (msg.role === 'assistant' && msg.tool_calls) {
        base.tool_calls = msg.tool_calls;
      }

      if (msg.role === 'tool') {
        base.tool_call_id = msg.tool_call_id;
        if (msg.name) base.name = msg.name;
      }

      formatted.push(base);
    });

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

    const openAITools = options?.tools && this.supportsTools() ? toOpenAITools(options.tools) : undefined;

    const controller = new AbortController();
    const timeoutMs = options?.timeoutMs || 90_000;
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    const targetOutputTokens = Math.max(options?.maxTokens ?? 16384, 16);

    try {
      const response = await fetch(this.apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent': 'Mozilla/5.0 (compatible; AetherGateway/1.0)',
          Authorization: `Bearer ${apiKey}`,
          ...this.getExtraHeaders(),
        },
        body: JSON.stringify({
          model: options?.model || this.model,
          messages: this.formatMessages(messages, options?.systemPrompt, options?.images),
          // A temperature is only sent when the caller asked for one. A model
          // that does not take a temperature rejects the whole request over
          // it, and a default of 0.7 was doing exactly that.
          temperature: options?.temperature,
          top_p: options?.topP,
          stop: options?.stop,
          response_format: options?.responseFormat,
          reasoning_effort: options?.reasoningEffort,
          // Support high output limits and reasoning models (GLM, DeepSeek R1, o1)
          max_tokens: targetOutputTokens,
          max_completion_tokens: targetOutputTokens,
          stream: false,
          tools: openAITools,
          tool_choice: openAITools ? (options?.toolChoice ?? 'auto') : undefined,
          parallel_tool_calls: openAITools ? options?.parallelToolCalls : undefined,
        }),
        signal: options?.signal ? options.signal : controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        const errorText = await response.text().catch(() => '');
        if (isFailoverStatus(response.status)) {
          // The request itself was fine, so another backend can serve it.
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
      const content = readContent(choice?.message);
      const toolCalls = choice?.message?.tool_calls;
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
        toolCalls: toolCalls?.map((tc: { function: { name: string; arguments: string } }) => ({
          name: tc.function.name,
          arguments: tc.function.arguments,
        })),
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

    const openAITools = options?.tools && this.supportsTools() ? toOpenAITools(options.tools) : undefined;

    const controller = new AbortController();
    const timeoutMs = options?.timeoutMs || 120_000;
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    const targetOutputTokens = Math.max(options?.maxTokens ?? 16384, 16);

    let response: Response;
    try {
      response = await fetch(this.apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream, application/json',
          'User-Agent': 'Mozilla/5.0 (compatible; AetherGateway/1.0)',
          Authorization: `Bearer ${apiKey}`,
          ...this.getExtraHeaders(),
        },
        body: JSON.stringify({
          model: options?.model || this.model,
          messages: this.formatMessages(messages, options?.systemPrompt, options?.images),
          // A temperature is only sent when the caller asked for one. A model
          // that does not take a temperature rejects the whole request over
          // it, and a default of 0.7 was doing exactly that.
          temperature: options?.temperature,
          top_p: options?.topP,
          stop: options?.stop,
          response_format: options?.responseFormat,
          reasoning_effort: options?.reasoningEffort,
          // Support high output limits and reasoning models (GLM, DeepSeek R1, o1)
          max_tokens: targetOutputTokens,
          max_completion_tokens: targetOutputTokens,
          stream: true,
          // Without this the provider sends no usage block, and a streamed
          // request would be metered as zero tokens.
          stream_options: { include_usage: true },
          tools: openAITools,
          tool_choice: openAITools ? (options?.toolChoice ?? 'auto') : undefined,
          parallel_tool_calls: openAITools ? options?.parallelToolCalls : undefined,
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
      if (isFailoverStatus(response.status)) {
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
    let hasContentOrTool = false;
    let reasoningFallback = '';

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
              if (!hasContentOrTool && reasoningFallback) {
                yield {
                  type: 'text',
                  content: reasoningFallback,
                  provider: this.name,
                  model: this.model,
                };
              }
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
              const contentDelta = readDeltaContent(delta);
              const reasoningDelta = readDeltaReasoning(delta);
              const finishReason = parsed.choices?.[0]?.finish_reason;
              const toolCallsDelta = delta?.tool_calls;

              // The provider sends the token counts in a final chunk with no
              // choices, when it is asked to include usage.
              if (parsed.usage) {
                yield {
                  type: 'usage',
                  provider: this.name,
                  model: this.model,
                  inputTokens: parsed.usage.prompt_tokens,
                  outputTokens: parsed.usage.completion_tokens,
                  totalTokens: parsed.usage.total_tokens,
                };
              }

              if (reasoningDelta && !contentDelta) {
                reasoningFallback += reasoningDelta;
                yield {
                  type: 'text',
                  content: '',
                  reasoning: reasoningDelta,
                  provider: this.name,
                  model: this.model,
                };
              }

              if (contentDelta) {
                hasContentOrTool = true;
                yield {
                  type: 'text',
                  content: contentDelta,
                  provider: this.name,
                  model: this.model,
                };
              }

              if (toolCallsDelta && toolCallsDelta.length > 0) {
                hasContentOrTool = true;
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
                if (!hasContentOrTool && reasoningFallback) {
                  hasContentOrTool = true;
                  yield {
                    type: 'text',
                    content: reasoningFallback,
                    provider: this.name,
                    model: this.model,
                  };
                }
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