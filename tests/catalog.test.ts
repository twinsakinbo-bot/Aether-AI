import { describe, it, expect } from 'vitest';
import {
  buildOurSlug,
  canonicalSignature,
  cleanDescription,
  humanizeModelName,
  inferTier,
  LiveModel,
} from '@/lib/gateway/catalog';

/**
 * Catalogue deduplication.
 *
 * The catalogue merges two providers' live lists into one. The rule that
 * matters to a user is that the same model must not appear twice, so these
 * tests pin the normalisation that makes that true and the cases where it
 * must NOT collapse two different models into one.
 */

describe('canonicalSignature', () => {
  it('drops the vendor routing prefix', () => {
    expect(canonicalSignature('meta-llama/llama-3.3-70b')).toBe('llama-3-3-70b');
    expect(canonicalSignature('llama-3.3-70b')).toBe('llama-3-3-70b');
  });

  it('collapses the same model listed under different serving variants', () => {
    // The same weights, offered as an instruct and a chat variant.
    expect(canonicalSignature('llama-3.3-70b-versatile')).toBe(
      canonicalSignature('llama-3.3-70b-instruct')
    );
  });

  it('drops the price tag so a free listing matches the paid one', () => {
    expect(canonicalSignature('qwen/qwen3-coder:free')).toBe(
      canonicalSignature('qwen/qwen3-coder')
    );
  });

  it('normalises version dots to dashes', () => {
    expect(canonicalSignature('anthropic/claude-3.5-sonnet')).toBe('claude-3-5-sonnet');
    expect(canonicalSignature('claude-3-5-sonnet')).toBe('claude-3-5-sonnet');
  });

  it('drops a trailing build date', () => {
    expect(canonicalSignature('qwen/qwen3-5-plus-20260420')).toBe('qwen3-5-plus');
    expect(canonicalSignature('qwen/qwen3-5-plus')).toBe('qwen3-5-plus');
  });

  it('keeps genuinely different models apart', () => {
    // Different sizes are different models.
    expect(canonicalSignature('llama-3.3-70b')).not.toBe(canonicalSignature('llama-3.3-8b'));
    // Different families are different models.
    expect(canonicalSignature('openai/gpt-4o')).not.toBe(canonicalSignature('openai/gpt-4o-mini'));
    // A model and its quantised sibling are different models.
    expect(canonicalSignature('qwen/qwen3-32b')).not.toBe(canonicalSignature('qwen/qwen3-30b-a3b'));
  });

  it('returns an empty signature for an empty id', () => {
    expect(canonicalSignature('')).toBe('');
    expect(canonicalSignature('   ')).toBe('');
  });
});

describe('buildOurSlug', () => {
  it('publishes under our own namespace', () => {
    expect(buildOurSlug('meta-llama/llama-3.3-70b-instruct')).toBe('aether-llama-3-3-70b');
  });

  it('gives two providers offering the same model the same published id', () => {
    expect(buildOurSlug('alibaba/qwen3-coder')).toBe(buildOurSlug('qwen/qwen3-coder'));
  });

  it('never exceeds the id length limit', () => {
    const long = `vendor/${'very-long-model-name-'.repeat(6)}end`;
    expect(buildOurSlug(long).length).toBeLessThanOrEqual(64);
  });

  it('does not collide when two long names share a prefix', () => {
    const a = `vendor/${'shared-prefix-model-name-'.repeat(4)}aaa`;
    const b = `vendor/${'shared-prefix-model-name-'.repeat(4)}bbb`;
    expect(buildOurSlug(a)).not.toBe(buildOurSlug(b));
  });
});

describe('humanizeModelName', () => {
  it('strips the vendor prefix', () => {
    expect(humanizeModelName('meta-llama/llama-3.3-70b')).toBe('Llama 3.3 70b');
  });

  it('keeps version dots readable', () => {
    expect(humanizeModelName('qwen/qwen3-5-plus')).toContain('3.5');
  });

  it('uppercases known acronyms', () => {
    expect(humanizeModelName('vendor/llm-model')).toContain('LLM');
  });

  it('strips the free tag', () => {
    expect(humanizeModelName('qwen/qwen3-coder:free')).not.toContain('free');
  });
});

describe('cleanDescription', () => {
  it('turns a markdown link into its text', () => {
    const cleaned = cleanDescription(
      'Powered by [GPT-5 Mini](https://openrouter.ai/openai/gpt-5-mini), which is fast.'
    );
    expect(cleaned).toContain('GPT-5 Mini');
    expect(cleaned).not.toContain('openrouter.ai');
    expect(cleaned).not.toContain('](');
  });

  it('removes a bare url', () => {
    const cleaned = cleanDescription('See https://openrouter.ai/models for the list.');
    expect(cleaned).not.toContain('openrouter.ai');
  });

  it('names the backend no more than once', () => {
    for (const backend of ['OpenRouter', 'Groq', 'Cerebras', 'Vercel AI Gateway']) {
      const cleaned = cleanDescription(`This model runs on ${backend} today.`);
      expect(cleaned).not.toContain(backend);
    }
  });

  it('keeps the maker of the model', () => {
    // Meta and OpenAI are not backends. They are who made the model, and
    // that is public.
    const cleaned = cleanDescription('A model from Meta, based on Llama.');
    expect(cleaned).toContain('Meta');
  });

  it('does not mangle a word that merely contains a backend name', () => {
    const cleaned = cleanDescription('The GroqCloud deployment and the Groqness of it.');
    expect(cleaned).toContain('GroqCloud');
  });

  it('handles nothing at all', () => {
    expect(cleanDescription(undefined)).toBeNull();
    expect(cleanDescription('')).toBeNull();
  });
});

describe('inferTier', () => {
  const withTags = (id: string, tags: string[], pricing: { input: string; output: string }): LiveModel => ({
    id,
    tags,
    pricing,
  });

  it('puts a small model in the fast tier', () => {
    const tier = inferTier(withTags('x/llama-3.3-8b', [], { input: '0.00000005', output: '0.00000008' }), 0.05, 0.08);
    expect(tier).toBe('fast');
  });

  it('puts a free model in the fast tier', () => {
    const tier = inferTier(withTags('x/some-free-model', [], { input: '0', output: '0' }), 0, 0);
    expect(tier).toBe('fast');
  });

  it('does not make a vision model its own tier', () => {
    const tier = inferTier(
      withTags('x/qwen3-vl-instruct', ['vision'], { input: '0.0000002', output: '0.0000006' }),
      0.2,
      0.6
    );
    // Vision is a capability. A model that can see is still a general
    // purpose model, and putting it in its own tier stopped the picker
    // choosing it for ordinary work.
    expect(tier).not.toBe('vision');
    expect(tier).toBe('balanced');
  });

  it('does not make a reasoning model its own tier', () => {
    const tier = inferTier(
      withTags('x/deepseek-r1', ['reasoning'], { input: '0.000003', output: '0.000008' }),
      3,
      8
    );
    // Reasoning is a capability, and the tier is about speed and quality.
    expect(tier).not.toBe('reasoning');
  });

  it('does not call a cheap model a reasoning model just because it supports the parameter', () => {
    // A cheap model that merely accepts a reasoning parameter is still fast.
    const tier = inferTier(
      {
        id: 'x/cheap-model-8b',
        supported_parameters: ['reasoning', 'tools'],
        pricing: { input: '0.00000002', output: '0.00000005' },
      },
      0.02,
      0.05
    );
    expect(tier).toBe('fast');
  });

  it('puts a large paid model in the quality tier', () => {
    const tier = inferTier(
      withTags('x/claude-opus-4', [], { input: '0.000015', output: '0.000075' }),
      15,
      75
    );
    expect(tier).toBe('quality');
  });
});
