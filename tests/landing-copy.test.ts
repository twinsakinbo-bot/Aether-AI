import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';
import { DEFAULT_PLAN_LIMITS } from '@/lib/gateway/usage';
import { buildOurSlug, canonicalSignature } from '@/lib/gateway/catalog';

const repoRoot = path.resolve(__dirname, '..');
const read = (...p: string[]) => readFileSync(path.join(repoRoot, ...p), 'utf8');

/**
 * Landing page copy must match the product.
 *
 * Marketing claims drift from the code the moment nobody checks. This asserts
 * the specific numbers and capabilities the page advertises against the actual
 * implementations, so a page can never quietly claim something the gateway
 * cannot do. A gateway whose landing page overstates the free allowance is
 * worse than one with no landing page at all, because the discrepancy only
 * shows up on a customer's invoice.
 */

const page = read('src', 'app', 'page.tsx');
const pricing = read('src', 'app', 'pricing', 'page.tsx');

/** Strips comments so a phrase named in a comment is not a false positive. */
function withoutComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
}

describe('the free allowance the page advertises is the one the gateway enforces', () => {
  it('quotes the enforced free token ceiling', () => {
    const free = DEFAULT_PLAN_LIMITS.free;
    expect(free.signup).toBe(10_000_000);
    expect(free.daily).toBe(1_000_000);
    // The free plan is a sign-up grant and a daily ceiling, so the page
    // quotes ten million and a million.
    expect(page).toMatch(/[Tt]en million tokens/);
    expect(page).toMatch(/million\s+tokens\s+a\s+day/);
  });

  it('quotes the enforced free token ceiling and nothing else', () => {
    const free = DEFAULT_PLAN_LIMITS.free;
    // A plan caps tokens and nothing else.
    expect(Object.keys(free).sort()).toEqual(['daily', 'signup', 'tokens']);
  });

  it('the pricing page quotes the same free allowance as the landing page', () => {
    expect(pricing).toMatch(/[Tt]en million tokens/);
    expect(pricing).toMatch(/million\s+tokens\s+a\s+day/);
  });

  it('the seeded plan row carries the same ceiling', () => {
    const seed = read('prisma', 'seed.mjs');
    expect(seed).toMatch(/signupTokens:\s*10_000_000/);
    expect(seed).toMatch(/dailyTokens:\s*1_000_000/);
  });
});

describe('the endpoint the page shows is the endpoint that exists', () => {
  it('points at the real chat completions route', () => {
    expect(page).toContain('/api/v1/chat/completions');
    // The route file must exist at the path the docs and the page advertise.
    expect(() => read('src', 'app', 'api', 'v1', 'chat', 'completions', 'route.ts')).not.toThrow();
  });

  it('the route actually handles POST', () => {
    const route = read('src', 'app', 'api', 'v1', 'chat', 'completions', 'route.ts');
    expect(route).toMatch(/export async function POST/);
  });

  it('the models route the docs advertise exists', () => {
    const route = read('src', 'app', 'api', 'v1', 'models', 'route.ts');
    expect(route).toMatch(/export async function GET/);
  });
});

describe('the model ids the page shows are ids the catalogue produces', () => {
  it('the example id is one the slug builder can produce', () => {
    const example = 'aether-llama-3-3-70b';
    expect(page).toContain(example);
    // Both provider listings in the page's own id map must reduce to it.
    expect(buildOurSlug('meta-llama/llama-3.3-70b-instruct:free')).toBe(example);
    expect(buildOurSlug('llama-3.3-70b-versatile')).toBe(example);
  });

  it('the two listings the page shows do collapse onto one id', () => {
    expect(canonicalSignature('meta-llama/llama-3.3-70b-instruct:free')).toBe(
      canonicalSignature('llama-3.3-70b-versatile')
    );
  });

  it('the catalogue really does deduplicate', () => {
    const catalog = read('src', 'lib', 'gateway', 'catalog.ts');
    expect(catalog).toMatch(/bySignature/);
  });
});

describe('the failover order the page describes is the order the router uses', () => {
  const router = read('src', 'lib', 'gateway', 'router.ts');

  it('tries the requested model first', () => {
    // Match the numbered code comments, not the file's header comment, which
    // describes the same order in prose.
    const first = router.indexOf('// 1. The requested model');
    const tierFallback = router.indexOf('// 2. Another model of the same tier');

    expect(first).toBeGreaterThan(-1);
    expect(tierFallback).toBeGreaterThan(first);
  });

  it('tries the same model on another backend before a different model', () => {
    // The same model on another backend is inside the first step, because it
    // is the same model and only the backend differs.
    expect(router).toMatch(/the other backends that serve the same one/i);
    expect(router).toMatch(/gatewayOffering/);
  });

  it('only fails over on retryable errors', () => {
    // A 400 or 401 must come straight back, otherwise a rejected request
    // burns the caller's quota for nothing.
    expect(router).toMatch(/isRetryableError/);
    expect(router).toMatch(/if \(!isRetryableError\(err\)\) \{\s*if \(!candidate\.isSubstitute\) throw err;/);
  });

  it('the page says a 429 or 5xx moves to the next candidate', () => {
    expect(page).toMatch(/429 or a 5xx moves to the next candidate/i);
  });
});

describe('the provider count on the page is not hardcoded', () => {
  it('reads the enabled providers from the database', () => {
    expect(page).toMatch(/listProviders/);
  });

  it('reads the model count from the database', () => {
    expect(page).toMatch(/listCatalog/);
  });
});

describe('the auto-routing claim matches the implementation', () => {
  const router = read('src', 'lib', 'gateway', 'router.ts');

  it('routes images to a vision model', () => {
    expect(router).toMatch(/hasImages/);
    expect(router).toMatch(/vision/);
  });

  it('routes a reasoning budget to a reasoning model', () => {
    expect(router).toMatch(/wantsReasoning/);
  });

  it('accepts the literal string "auto" as the model', () => {
    const route = read('src', 'app', 'api', 'v1', 'chat', 'completions', 'route.ts');
    expect(route).toMatch(/'auto'/);
  });
});

describe('the gateway authenticates with keys it does not store in the clear', () => {
  it('stores a hash rather than the key', () => {
    const keys = read('src', 'lib', 'gateway', 'keys.ts');
    expect(keys).toMatch(/createHash\('sha256'\)/);
    expect(keys).not.toMatch(/keyHash:\s*plaintext/);
  });

  it('the admin provider API never returns a stored key', () => {
    const route = read('src', 'app', 'api', 'admin', 'providers', 'route.ts');
    expect(route).toMatch(/hasApiKey/);
    expect(route).toMatch(/redact/);
  });

  it('every admin route requires admin access', () => {
    const routes = [
      ['src', 'app', 'api', 'admin', 'providers', 'route.ts'],
      ['src', 'app', 'api', 'admin', 'providers', '[id]', 'route.ts'],
      ['src', 'app', 'api', 'admin', 'models', 'route.ts'],
      ['src', 'app', 'api', 'admin', 'models', '[id]', 'route.ts'],
      ['src', 'app', 'api', 'admin', 'catalog', 'sync', 'route.ts'],
    ];
    for (const segments of routes) {
      const source = read(...segments);
      expect(source).toMatch(/requireAdmin/);
    }
  });
});

describe('the landing page avoids clone boilerplate', () => {
  it('drops the generic marketing headings that made it read as a template', () => {
    const rendered = withoutComments(page);
    const banned = [
      'Everything you need',
      'Ready to get started?',
      'How it works',
      'A calmer way to work with AI',
      'Resilient by default',
      'Get started in minutes',
      'Built for the future',
    ];
    for (const phrase of banned) {
      expect(rendered).not.toContain(phrase);
    }
  });

  it('leads with a specific claim rather than a vibe', () => {
    expect(page).toMatch(/One API for/i);
  });

  it('does not use em dashes in the rendered copy', () => {
    // The writing guidance bans em dashes. They are easy to reintroduce by
    // accident, and they are a strong signal of unreviewed copy.
    const rendered = withoutComments(page);
    expect(rendered).not.toMatch(/—/);
  });
});

describe('the plan catalog sanity', () => {
  it('has the advertised tiers', () => {
    const plans = read('prisma', 'seed.mjs');
    for (const slug of ['free', 'starter', 'pro', 'business', 'unlimited']) {
      expect(plans).toContain(`slug: '${slug}'`);
    }
  });
});
