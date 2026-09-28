import { AIProvider, AIResponse, AIStreamChunk, GenerationOptions, Message } from './types';
import { CloudflareProvider } from './providers/cloudflare';
import { GatewayProvider } from './providers/gateway';
import { GroqProvider } from './providers/groq';
import { CerebrasProvider } from './providers/cerebras';
import { OpenRouterProvider } from './providers/openrouter';
import { AllProvidersFailedError, isRetryableError } from './errors';
import { prisma } from '../db/prisma';

export class ProviderRouter {
  private providers: AIProvider[];

  constructor(customProviders?: AIProvider[]) {
    this.providers = customProviders || [
      new CloudflareProvider(),
      new GatewayProvider(),
      new GroqProvider(),
      new CerebrasProvider(),
      new OpenRouterProvider(),
    ];
  }

  private async logProviderEvent(
    provider: string,
    model: string,
    status: 'SUCCESS' | 'FAILURE',
    statusCode?: number,
    latencyMs: number = 0,
    fallbackTriggered: boolean = false,
    errorMessage?: string
  ) {
    try {
      if (process.env.NODE_ENV === 'test') return;
      await prisma.providerEvent.create({
        data: {
          provider,
          model,
          status,
          statusCode: statusCode || null,
          latencyMs,
          fallbackTriggered,
          errorMessage: errorMessage || null,
        },
      });
    } catch {
      // Ignore DB logging failures in dev/runtime
    }
  }

  public async generateResponse(
    messages: Message[],
    options?: GenerationOptions
  ): Promise<AIResponse> {
    let lastError: Error | undefined;
    let fallbackTriggered = false;

    for (let i = 0; i < this.providers.length; i++) {
      const provider = this.providers[i];
      const startTime = Date.now();

      if (!provider.isAvailable()) {
        continue;
      }

      try {
        const response = await provider.generateResponse(messages, options);
        const latencyMs = Date.now() - startTime;

        await this.logProviderEvent(
          provider.name,
          provider.model,
          'SUCCESS',
          200,
          latencyMs,
          fallbackTriggered
        );

        return response;
      } catch (err: unknown) {
        const error = err as Error;
        const latencyMs = Date.now() - startTime;
        lastError = error;

        const statusCode = (error as { statusCode?: number }).statusCode;
        await this.logProviderEvent(
          provider.name,
          provider.model,
          'FAILURE',
          statusCode,
          latencyMs,
          fallbackTriggered,
          error.message
        );

        if (!isRetryableError(error)) {
          throw error;
        }

        fallbackTriggered = true;
      }
    }

    throw new AllProvidersFailedError(
      'Aether AI is temporarily unavailable. All providers failed to respond.',
      lastError
    );
  }

  public async *streamResponse(
    messages: Message[],
    options?: GenerationOptions
  ): AsyncIterable<AIStreamChunk> {
    let lastError: Error | undefined;
    let fallbackTriggered = false;

    for (let i = 0; i < this.providers.length; i++) {
      const provider = this.providers[i];
      const startTime = Date.now();

      if (!provider.isAvailable()) {
        continue;
      }

      let hasEmittedContent = false;

      try {
        const stream = provider.streamResponse(messages, options);
        for await (const chunk of stream) {
          if (chunk.type === 'text' && chunk.content) {
            hasEmittedContent = true;
          }
          yield chunk;
        }

        const latencyMs = Date.now() - startTime;
        await this.logProviderEvent(
          provider.name,
          provider.model,
          'SUCCESS',
          200,
          latencyMs,
          fallbackTriggered
        );

        return; // Successfully completed stream
      } catch (err: unknown) {
        const error = err as Error;
        const latencyMs = Date.now() - startTime;
        lastError = error;

        const statusCode = (error as { statusCode?: number }).statusCode;
        await this.logProviderEvent(
          provider.name,
          provider.model,
          'FAILURE',
          statusCode,
          latencyMs,
          fallbackTriggered,
          error.message
        );

        if (hasEmittedContent) {
          // If we already emitted text to the user, DO NOT restart the stream from scratch.
          yield {
            type: 'error',
            error: 'Connection interrupted while streaming. Click Regenerate to retry.',
            provider: provider.name,
          };
          return;
        }

        if (!isRetryableError(error)) {
          yield {
            type: 'error',
            error: error.message,
            provider: provider.name,
          };
          return;
        }

        fallbackTriggered = true;
      }
    }

    yield {
      type: 'error',
      error: 'Aether is temporarily unavailable. Please try again in a moment.',
    };
  }
}

export const defaultRouter = new ProviderRouter();
