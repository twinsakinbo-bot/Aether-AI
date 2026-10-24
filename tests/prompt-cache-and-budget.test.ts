import { describe, it, expect, beforeEach } from 'vitest';
import {
  buildPromptFingerprint,
  isCacheableRequest,
  getCachedPromptResponse,
  storeCachedPromptResponse,
  clearPromptCache,
  getPromptCacheStats,
} from '@/lib/gateway/prompt-cache';
import { parsePlanOverride, formatPlanOverride } from '@/lib/gateway/keys';

describe('Prompt Caching', () => {
  beforeEach(() => {
    clearPromptCache();
  });

  it('generates consistent fingerprints for identical requests', () => {
    const fp1 = buildPromptFingerprint('aether-llama-3-3-70b', [
      { role: 'user', content: 'What is 2+2?' },
    ], { temperature: 0.2 });

    const fp2 = buildPromptFingerprint('aether-llama-3-3-70b', [
      { role: 'user', content: 'What is 2+2?' },
    ], { temperature: 0.2 });

    expect(fp1).toEqual(fp2);
    expect(typeof fp1).toBe('string');
    expect(fp1.length).toBe(64);
  });

  it('differentiates fingerprints when messages or models differ', () => {
    const fp1 = buildPromptFingerprint('aether-llama-3-3-70b', [
      { role: 'user', content: 'What is 2+2?' },
    ]);
    const fp2 = buildPromptFingerprint('aether-qwen-2-5-coder-32b', [
      { role: 'user', content: 'What is 2+2?' },
    ]);
    const fp3 = buildPromptFingerprint('aether-llama-3-3-70b', [
      { role: 'user', content: 'What is 2+3?' },
    ]);

    expect(fp1).not.toEqual(fp2);
    expect(fp1).not.toEqual(fp3);
  });

  it('identifies cacheable requests based on temperature or explicit flag', () => {
    expect(isCacheableRequest({ temperature: 0.0 })).toBe(true);
    expect(isCacheableRequest({ temperature: 0.3 })).toBe(true);
    expect(isCacheableRequest({ temperature: 0.4 })).toBe(true);
    expect(isCacheableRequest({ temperature: 0.7 })).toBe(false);
    expect(isCacheableRequest({ temperature: 1.0 })).toBe(false);
    expect(isCacheableRequest({ cache: true, temperature: 0.9 })).toBe(true);
    expect(isCacheableRequest({ cache: false, temperature: 0.1 })).toBe(false);
  });

  it('stores and retrieves cached completions with hit statistics', () => {
    const fp = 'test-fp-123';
    const mockResponse = {
      content: '4',
      provider: 'mock-provider',
      model: 'mock-model',
      finishReason: 'stop',
      usage: { inputTokens: 5, outputTokens: 2, totalTokens: 7 },
    };

    expect(getCachedPromptResponse(fp)).toBeNull();

    storeCachedPromptResponse(fp, {
      response: mockResponse,
      provider: 'mock-provider',
      model: 'mock-model',
    });

    const cached = getCachedPromptResponse(fp);
    expect(cached).not.toBeNull();
    expect(cached?.response.content).toBe('4');

    const stats = getPromptCacheStats();
    expect(stats.hits).toBe(1);
    expect(stats.misses).toBe(1);
    expect(stats.tokensSaved).toBe(7);
  });
});

describe('Key Spending Budgets and Overrides', () => {
  it('parses budget overrides correctly', () => {
    expect(parsePlanOverride(null)).toEqual({ planSlug: null, budgetTokens: null });
    expect(parsePlanOverride('budget:5000000')).toEqual({
      planSlug: null,
      budgetTokens: 5000000,
    });
    expect(parsePlanOverride('pro:budget:10000000')).toEqual({
      planSlug: 'pro',
      budgetTokens: 10000000,
    });
    expect(parsePlanOverride('starter')).toEqual({
      planSlug: 'starter',
      budgetTokens: null,
    });
  });

  it('formats plan and budget overrides cleanly', () => {
    expect(formatPlanOverride(null, null)).toBeNull();
    expect(formatPlanOverride(null, 5000000)).toBe('budget:5000000');
    expect(formatPlanOverride('pro', null)).toBe('pro');
    expect(formatPlanOverride('pro', 10000000)).toBe('pro:budget:10000000');
  });
});
