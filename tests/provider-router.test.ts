import { describe, it, expect, vi } from 'vitest';
import { ProviderRouter } from '../src/lib/ai/router';
import { AIProvider, AIResponse, Message } from '../src/lib/ai/types';
import { TemporaryProviderError, PermanentProviderError, AllProvidersFailedError } from '../src/lib/ai/errors';

class MockProvider implements AIProvider {
  constructor(
    public name: string,
    public model: string = 'test-model',
    private behavior: () => Promise<AIResponse>
  ) {}

  isAvailable(): boolean {
    return true;
  }

  async generateResponse(_messages: Message[]): Promise<AIResponse> {
    return this.behavior();
  }

  async *streamResponse(_messages: Message[]) {
    const res = await this.behavior();
    yield { type: 'text' as const, content: res.content, provider: this.name, model: this.model };
    yield { type: 'done' as const, provider: this.name, model: this.model };
  }
}

describe('Aether AI ProviderRouter Failover Chain', () => {
  const dummyMessages: Message[] = [{ role: 'user', content: 'Hello' }];

  it('Test 1: Groq succeeds -> Cerebras & OpenRouter skipped', async () => {
    const groqCall = vi.fn().mockResolvedValue({
      content: 'Response from Groq',
      provider: 'groq',
      model: 'llama-3.3-70b-versatile',
    });
    const cerebrasCall = vi.fn();
    const openrouterCall = vi.fn();

    const groq = new MockProvider('groq', 'llama-3.3-70b-versatile', groqCall);
    const cerebras = new MockProvider('cerebras', 'llama3.3-70b', cerebrasCall);
    const openrouter = new MockProvider('openrouter', 'meta-llama/llama-3.3-70b-instruct:free', openrouterCall);

    const router = new ProviderRouter([groq, cerebras, openrouter]);
    const response = await router.generateResponse(dummyMessages);

    expect(response.provider).toBe('groq');
    expect(response.content).toBe('Response from Groq');
    expect(groqCall).toHaveBeenCalledTimes(1);
    expect(cerebrasCall).not.toHaveBeenCalled();
    expect(openrouterCall).not.toHaveBeenCalled();
  });

  it('Test 2: Groq returns 429 rate limit -> Cerebras attempted and succeeds', async () => {
    const groqCall = vi.fn().mockRejectedValue(
      new TemporaryProviderError('Groq rate limited', 'groq', 429)
    );
    const cerebrasCall = vi.fn().mockResolvedValue({
      content: 'Response from Cerebras',
      provider: 'cerebras',
      model: 'llama3.3-70b',
    });
    const openrouterCall = vi.fn();

    const groq = new MockProvider('groq', 'llama-3.3-70b-versatile', groqCall);
    const cerebras = new MockProvider('cerebras', 'llama3.3-70b', cerebrasCall);
    const openrouter = new MockProvider('openrouter', 'meta-llama/llama-3.3-70b-instruct:free', openrouterCall);

    const router = new ProviderRouter([groq, cerebras, openrouter]);
    const response = await router.generateResponse(dummyMessages);

    expect(response.provider).toBe('cerebras');
    expect(response.content).toBe('Response from Cerebras');
    expect(groqCall).toHaveBeenCalledTimes(1);
    expect(cerebrasCall).toHaveBeenCalledTimes(1);
    expect(openrouterCall).not.toHaveBeenCalled();
  });

  it('Test 3: Groq fails & Cerebras fails -> OpenRouter attempted and succeeds', async () => {
    const groqCall = vi.fn().mockRejectedValue(
      new TemporaryProviderError('Groq 503 unavailable', 'groq', 503)
    );
    const cerebrasCall = vi.fn().mockRejectedValue(
      new TemporaryProviderError('Cerebras timeout', 'cerebras', 408)
    );
    const openrouterCall = vi.fn().mockResolvedValue({
      content: 'Response from OpenRouter',
      provider: 'openrouter',
      model: 'meta-llama/llama-3.3-70b-instruct:free',
    });

    const groq = new MockProvider('groq', 'llama-3.3-70b-versatile', groqCall);
    const cerebras = new MockProvider('cerebras', 'llama3.3-70b', cerebrasCall);
    const openrouter = new MockProvider('openrouter', 'meta-llama/llama-3.3-70b-instruct:free', openrouterCall);

    const router = new ProviderRouter([groq, cerebras, openrouter]);
    const response = await router.generateResponse(dummyMessages);

    expect(response.provider).toBe('openrouter');
    expect(response.content).toBe('Response from OpenRouter');
    expect(groqCall).toHaveBeenCalledTimes(1);
    expect(cerebrasCall).toHaveBeenCalledTimes(1);
    expect(openrouterCall).toHaveBeenCalledTimes(1);
  });

  it('Test 4: All providers fail -> Throws AllProvidersFailedError', async () => {
    const groqCall = vi.fn().mockRejectedValue(
      new TemporaryProviderError('Groq failed', 'groq', 500)
    );
    const cerebrasCall = vi.fn().mockRejectedValue(
      new TemporaryProviderError('Cerebras failed', 'cerebras', 502)
    );
    const openrouterCall = vi.fn().mockRejectedValue(
      new TemporaryProviderError('OpenRouter failed', 'openrouter', 504)
    );

    const groq = new MockProvider('groq', 'llama-3.3-70b-versatile', groqCall);
    const cerebras = new MockProvider('cerebras', 'llama3.3-70b', cerebrasCall);
    const openrouter = new MockProvider('openrouter', 'meta-llama/llama-3.3-70b-instruct:free', openrouterCall);

    const router = new ProviderRouter([groq, cerebras, openrouter]);

    await expect(router.generateResponse(dummyMessages)).rejects.toThrow(
      AllProvidersFailedError
    );
  });

  it('Test 5: Groq returns permanent request error -> Does not burn through fallbacks', async () => {
    const groqCall = vi.fn().mockRejectedValue(
      new PermanentProviderError('Invalid parameters', 'groq', 400)
    );
    const cerebrasCall = vi.fn();
    const openrouterCall = vi.fn();

    const groq = new MockProvider('groq', 'llama-3.3-70b-versatile', groqCall);
    const cerebras = new MockProvider('cerebras', 'llama3.3-70b', cerebrasCall);
    const openrouter = new MockProvider('openrouter', 'meta-llama/llama-3.3-70b-instruct:free', openrouterCall);

    const router = new ProviderRouter([groq, cerebras, openrouter]);

    await expect(router.generateResponse(dummyMessages)).rejects.toThrow(
      PermanentProviderError
    );
    expect(groqCall).toHaveBeenCalledTimes(1);
    expect(cerebrasCall).not.toHaveBeenCalled();
    expect(openrouterCall).not.toHaveBeenCalled();
  });
});
