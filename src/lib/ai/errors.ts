export class ProviderError extends Error {
  public provider: string;
  public statusCode?: number;
  public isRetryable: boolean;

  constructor(
    message: string,
    provider: string,
    statusCode?: number,
    isRetryable: boolean = true
  ) {
    super(message);
    this.name = 'ProviderError';
    this.provider = provider;
    this.statusCode = statusCode;
    this.isRetryable = isRetryable;
  }
}

export class TemporaryProviderError extends ProviderError {
  constructor(message: string, provider: string, statusCode?: number) {
    super(message, provider, statusCode, true);
    this.name = 'TemporaryProviderError';
  }
}

export class PermanentProviderError extends ProviderError {
  constructor(message: string, provider: string, statusCode?: number) {
    super(message, provider, statusCode, false);
    this.name = 'PermanentProviderError';
  }
}

export class AllProvidersFailedError extends Error {
  public lastError?: Error;

  constructor(message: string = 'All AI providers are temporarily unavailable', lastError?: Error) {
    super(message);
    this.name = 'AllProvidersFailedError';
    this.lastError = lastError;
  }
}

export function isRetryableError(error: unknown): boolean {
  if (error instanceof ProviderError) {
    return error.isRetryable;
  }
  if (error instanceof Error) {
    const msg = error.message.toLowerCase();
    return (
      msg.includes('rate limit') ||
      msg.includes('429') ||
      msg.includes('500') ||
      msg.includes('502') ||
      msg.includes('503') ||
      msg.includes('504') ||
      msg.includes('timeout') ||
      msg.includes('fetch failed') ||
      msg.includes('network') ||
      msg.includes('econnrefused')
    );
  }
  return true;
}
