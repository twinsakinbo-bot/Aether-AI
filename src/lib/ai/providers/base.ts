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

function usesMaxCompletionTokens(modelId: string): boolean {
  return /(^|[-_/])(o1|o3|o4|gpt-5)([-_.]|$)/i.test(modelId);
}

function combineSignals(timeoutSignal: AbortSignal, callerSignal?: AbortSignal): AbortSignal {
  if (!callerSignal) return timeoutSignal;
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.any === 'function') {
    return AbortSignal.any([timeoutSignal, callerSignal]);
  }
  return callerSignal;
}

function makeCallerAbortError(): Error {
  const err = new Error('The request was aborted by the client.');
  err.name = 'AbortError';
  return err;
}

const STREAM_IDLE_TIMEOUT_MS = 60_000;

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

  private buildTokenLimitField(
    targetModel: string,
    maxTokens?: number
  ): Record<string, number> {
    if (typeof maxTokens !== 'number' || !Number.isFinite(maxTokens) || maxTokens < 1) {
      return {};
    }
    const clamped = Math.floor(maxTokens);
    return usesMaxCompletionTokens(targetModel)
      ? { max_completion_tokens: clamped }
      : { max_tokens: clamped };
  }

  public async generateResponse(
    messages: Message[],
    options?: GenerationOptions
  ): Promise<AIResponse> {
    const startTime = Date.now();
    const apiKey = this.getApiKey();
    if (!apiKey) {
      throw new TemporaryProviderError(
        `API key for provider ${this.name} is not configured`,
        this.name,
        401
      );
    }

    const targetModel = options?.model || this.model;
    const openAITools = options?.tools && this.supportsTools() ? toOpenAITools(options.tools) : undefined;

    const controller = new AbortController();
    const timeoutMs = options?.timeoutMs || 90_000;
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    const signal = combineSignals(controller.signal, options?.signal);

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
          model: targetModel,
          messages: this.formatMessages(messages, options?.systemPrompt, options?.images),
          // A temperature is only sent when the caller asked for one. A model
          // that does not take a temperature rejects the whole request over
          // it, and a default of 0.7 was doing exactly that.
          temperature: options?.temperature,
          top_p: options?.topP,
          stop: options?.stop,
          response_format: options?.responseFormat,
          reasoning_effort: options?.reasoningEffort,
          ...this.buildTokenLimitField(targetModel, options?.maxTokens),
          stream: false,
          tools: openAITools,
          tool_choice: openAITools ? (options?.toolChoice ?? 'auto') : undefined,
          parallel_tool_calls: openAITools ? options?.parallelToolCalls : undefined,
        }),
        signal,
      });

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
      if (data?.error) {
        const errCode = typeof data.error?.code === 'number' ? data.error.code : 502;
        const errMsg =
          typeof data.error === 'string'
            ? data.error
            : typeof data.error?.message === 'string'
              ? data.error.message
              : JSON.stringify(data.error);
        if (isFailoverStatus(errCode)) {
          throw new TemporaryProviderError(
            `Provider ${this.name} returned error payload: ${errMsg}`,
            this.name,
            errCode
          );
        }
        throw new PermanentProviderError(
          `Provider ${this.name} returned error payload: ${errMsg}`,
          this.name,
          errCode
        );
      }

      const choice = data.choices?.[0];
      const content = readContent(choice?.message);
      const rawToolCalls = Array.isArray(choice?.message?.tool_calls)
        ? choice.message.tool_calls
        : undefined;
      const latencyMs = Date.now() - startTime;

      const parsedToolCalls = rawToolCalls
        ?.filter(
          (tc: unknown): tc is { function: { name: string; arguments?: string } } =>
            Boolean(
              tc &&
                typeof tc === 'object' &&
                'function' in tc &&
                (tc as { function?: { name?: unknown } }).function &&
                typeof (tc as { function: { name?: unknown } }).function.name === 'string'
            )
        )
        .map((tc: { function: { name: string; arguments?: string } }) => ({
          name: tc.function.name,
          arguments: typeof tc.function.arguments === 'string' ? tc.function.arguments : '{}',
        }));

      return {
        content,
        provider: this.name,
        model: targetModel,
        usage: {
          inputTokens: data.usage?.prompt_tokens,
          outputTokens: data.usage?.completion_tokens,
          totalTokens: data.usage?.total_tokens,
        },
        finishReason: choice?.finish_reason,
        latencyMs,
        toolCalls: parsedToolCalls && parsedToolCalls.length > 0 ? parsedToolCalls : undefined,
      };
    } catch (err: unknown) {
      if (err instanceof PermanentProviderError || err instanceof TemporaryProviderError) {
        throw err;
      }
      if (options?.signal?.aborted) {
        throw makeCallerAbortError();
      }
      const error = err as Error;
      if (error.name === 'AbortError' || error.name === 'TimeoutError') {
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
    } finally {
      clearTimeout(timeoutId);
    }
  }

  public async *streamResponse(
    messages: Message[],
    options?: GenerationOptions
  ): AsyncIterable<AIStreamChunk> {
    const apiKey = this.getApiKey();
    if (!apiKey) {
      throw new TemporaryProviderError(
        `API key for provider ${this.name} is not configured`,
        this.name,
        401
      );
    }

    const targetModel = options?.model || this.model;
    const openAITools = options?.tools && this.supportsTools() ? toOpenAITools(options.tools) : undefined;

    const controller = new AbortController();
    const timeoutMs = options?.timeoutMs || 120_000;
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    const signal = combineSignals(controller.signal, options?.signal);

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
          model: targetModel,
          messages: this.formatMessages(messages, options?.systemPrompt, options?.images),
          // A temperature is only sent when the caller asked for one. A model
          // that does not take a temperature rejects the whole request over
          // it, and a default of 0.7 was doing exactly that.
          temperature: options?.temperature,
          top_p: options?.topP,
          stop: options?.stop,
          response_format: options?.responseFormat,
          reasoning_effort: options?.reasoningEffort,
          ...this.buildTokenLimitField(targetModel, options?.maxTokens),
          stream: true,
          // Without this the provider sends no usage block, and a streamed
          // request would be metered as zero tokens.
          stream_options: { include_usage: true },
          tools: openAITools,
          tool_choice: openAITools ? (options?.toolChoice ?? 'auto') : undefined,
          parallel_tool_calls: openAITools ? options?.parallelToolCalls : undefined,
        }),
        signal,
      });
    } catch (err: unknown) {
      clearTimeout(timeoutId);
      if (options?.signal?.aborted) {
        throw makeCallerAbortError();
      }
      const error = err as Error;
      if (error.name === 'AbortError' || error.name === 'TimeoutError') {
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

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      clearTimeout(timeoutId);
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
      clearTimeout(timeoutId);
      throw new TemporaryProviderError(
        `Provider ${this.name} returned empty response body`,
        this.name
      );
    }

    clearTimeout(timeoutId);

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let hasContentOrTool = false;
    let reasoningFallback = '';
    let receivedDone = false;

    const processLine = (
      rawLine: string
    ): { chunks: AIStreamChunk[]; finished: boolean } => {
      const trimmed = rawLine.trim();
      if (!trimmed || trimmed.startsWith(':')) return { chunks: [], finished: false };
      if (!trimmed.startsWith('data:')) return { chunks: [], finished: false };

      const dataStr = trimmed.slice(5).trim();
      if (!dataStr) return { chunks: [], finished: false };

      if (dataStr === '[DONE]') {
        const chunks: AIStreamChunk[] = [];
        if (!hasContentOrTool && reasoningFallback) {
          hasContentOrTool = true;
          chunks.push({
            type: 'text',
            content: reasoningFallback,
            provider: this.name,
            model: targetModel,
          });
          reasoningFallback = '';
        }
        chunks.push({
          type: 'done',
          provider: this.name,
          model: targetModel,
        });
        return { chunks, finished: true };
      }

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(dataStr) as Record<string, unknown>;
      } catch {
        // Ignore malformed/partial JSON lines mid-stream
        return { chunks: [], finished: false };
      }

      if (parsed.error) {
        const errObj = parsed.error as { code?: unknown; message?: unknown };
        const errCode = typeof errObj?.code === 'number' ? errObj.code : 502;
        const errMsg =
          typeof parsed.error === 'string'
            ? parsed.error
            : typeof errObj?.message === 'string'
              ? errObj.message
              : JSON.stringify(parsed.error);
        if (isFailoverStatus(errCode)) {
          throw new TemporaryProviderError(
            `Provider ${this.name} stream error payload: ${errMsg}`,
            this.name,
            errCode
          );
        }
        throw new PermanentProviderError(
          `Provider ${this.name} stream error payload: ${errMsg}`,
          this.name,
          errCode
        );
      }

      const chunks: AIStreamChunk[] = [];
      const choices = parsed.choices as Array<{ delta?: Record<string, unknown>; finish_reason?: string }> | undefined;
      const delta = choices?.[0]?.delta;
      const contentDelta = readDeltaContent(delta);
      const reasoningDelta = readDeltaReasoning(delta);
      const finishReason = choices?.[0]?.finish_reason;
      const toolCallsDelta = Array.isArray(delta?.tool_calls) ? delta.tool_calls : undefined;
      const usage = parsed.usage as {
        prompt_tokens?: number;
        completion_tokens?: number;
        total_tokens?: number;
      } | undefined;

      // The provider sends the token counts in a final chunk with no
      // choices, when it is asked to include usage.
      if (usage) {
        chunks.push({
          type: 'usage',
          provider: this.name,
          model: targetModel,
          inputTokens: usage.prompt_tokens,
          outputTokens: usage.completion_tokens,
          totalTokens: usage.total_tokens,
        });
      }

      if (reasoningDelta) {
        reasoningFallback += reasoningDelta;
        chunks.push({
          type: 'text',
          content: '',
          reasoning: reasoningDelta,
          provider: this.name,
          model: targetModel,
        });
      }

      if (contentDelta) {
        hasContentOrTool = true;
        chunks.push({
          type: 'text',
          content: contentDelta,
          provider: this.name,
          model: targetModel,
        });
      }

      if (toolCallsDelta && toolCallsDelta.length > 0) {
        hasContentOrTool = true;
        chunks.push({
          type: 'tool_call',
          content: '',
          provider: this.name,
          model: targetModel,
          toolCalls: toolCallsDelta.map((tc: Record<string, unknown>) => {
            const fn = tc.function as { name?: string; arguments?: string } | undefined;
            return {
              index: typeof tc.index === 'number' ? tc.index : 0,
              id: typeof tc.id === 'string' ? tc.id : undefined,
              type: 'function' as const,
              function: {
                name: fn?.name,
                arguments: fn?.arguments,
              },
            };
          }),
        });
      }

      if (finishReason) {
        if (!hasContentOrTool && reasoningFallback) {
          hasContentOrTool = true;
          chunks.push({
            type: 'text',
            content: reasoningFallback,
            provider: this.name,
            model: targetModel,
          });
          reasoningFallback = '';
        }
        chunks.push({
          type: 'done',
          finishReason,
          provider: this.name,
          model: targetModel,
        });
      }

      return { chunks, finished: false };
    };

    try {
      while (true) {
        if (options?.signal?.aborted) {
          throw makeCallerAbortError();
        }

        let idleTimer: ReturnType<typeof setTimeout> | undefined;
        let readResult: ReadableStreamReadResult<Uint8Array>;
        try {
          readResult = await Promise.race([
            reader.read(),
            new Promise<never>((_, reject) => {
              idleTimer = setTimeout(() => {
                reject(
                  new TemporaryProviderError(
                    `Stream from ${this.name} stalled for ${STREAM_IDLE_TIMEOUT_MS}ms`,
                    this.name,
                    408
                  )
                );
              }, STREAM_IDLE_TIMEOUT_MS);
            }),
          ]);
        } finally {
          if (idleTimer) clearTimeout(idleTimer);
        }

        const { done, value } = readResult;
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          const { chunks, finished } = processLine(line);
          for (const chunk of chunks) yield chunk;
          if (finished) {
            receivedDone = true;
            return;
          }
        }
      }

      // Flush remaining UTF-8 bytes and trailing SSE buffer on EOF
      buffer += decoder.decode();
      if (buffer.trim()) {
        for (const line of buffer.split('\n')) {
          const { chunks, finished } = processLine(line);
          for (const chunk of chunks) yield chunk;
          if (finished) {
            receivedDone = true;
            return;
          }
        }
      }

      if (!receivedDone && !hasContentOrTool && reasoningFallback) {
        hasContentOrTool = true;
        yield {
          type: 'text',
          content: reasoningFallback,
          provider: this.name,
          model: targetModel,
        };
        reasoningFallback = '';
      }
    } catch (err: unknown) {
      if (err instanceof PermanentProviderError || err instanceof TemporaryProviderError) {
        throw err;
      }
      if (options?.signal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
        throw makeCallerAbortError();
      }
      const error = err as Error;
      throw new TemporaryProviderError(
        `Stream read error from ${this.name}: ${error.message}`,
        this.name
      );
    } finally {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  }
}