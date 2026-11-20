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

/**
 * Whether a provider status means another backend should try.
 *
 * The rule is about the request, not the provider. A 400 says the request
 * itself is wrong, so sending it to a different provider would fail the same
 * way and would burn the caller's quota. Everything else is a problem with
 * that one backend, and another backend may well serve the request.
 *
 * The case this exists for is a 404. A provider can list a model in its
 * catalogue and then stop serving it, and the catalogue entry does not
 * disappear until the next sync. The provider answers 404 with "no provider
 * serves this model anymore", which is precisely the situation a failover
 * exists to handle. Treating that as terminal made one dead listing take
 * down every request for that model.
 *
 * A 401 or 403 is the same shape: that provider's key is wrong or revoked,
 * and the request is fine.
 */
export function isFailoverStatus(status: number): boolean {
  // The request is malformed. Another backend will reject it the same way.
  if (status === 400 || status === 422) return false;

  return true;
}

export function isRetryableError(error: unknown): boolean {
  if (error instanceof ProviderError) {
    return error.isRetryable;
  }
  if (error instanceof Error) {
    if (error.name === 'AbortError') return false;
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
      msg.includes('econnrefused') ||
      msg.includes('econnreset') ||
      msg.includes('etimedout') ||
      msg.includes('enotfound') ||
      msg.includes('socket hang up') ||
      msg.includes('epipe')
    );
  }
  return false;
}
