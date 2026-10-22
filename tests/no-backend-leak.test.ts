import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'fs';
import path from 'path';

const repoRoot = path.resolve(__dirname, '..');
const read = (...p: string[]) => readFileSync(path.join(repoRoot, ...p), 'utf8');

/**
 * The backends are the operator's business.
 *
 * A page or a payload that names a supplier tells a competitor where to buy,
 * and tells a visitor where to route around the gateway. The model id is the
 * whole contract, and it is enough.
 *
 * The model's own vendor is public knowledge and is not a leak. Llama is
 * Meta's whoever serves it. What must not appear is the name of a supplier the
 * gateway buys inference from.
 */
const BACKENDS = [
  'Vercel AI Gateway',
  'OpenRouter',
  'Groq',
  'Cerebras',
  'Cloudflare Workers AI',
  'ai-gateway.vercel.sh',
  'openrouter.ai',
  'api.groq.com',
  'api.cerebras.ai',
  'api.cloudflare.com',
];

/** The pages a visitor can reach without an account. */
const PUBLIC_PAGES = [
  ['src', 'app', 'page.tsx'],
  ['src', 'app', 'models', 'page.tsx'],
  ['src', 'app', 'models', '[slug]', 'page.tsx'],
  ['src', 'app', 'pricing', 'page.tsx'],
  ['src', 'app', 'docs', 'page.tsx'],
  ['src', 'app', 'playground', 'page.tsx'],
  ['src', 'app', 'about', 'page.tsx'],
  ['src', 'app', 'contact', 'page.tsx'],
  ['src', 'app', 'changelog', 'page.tsx'],
  ['src', 'app', 'login', 'page.tsx'],
  ['src', 'app', 'legal', 'terms', 'page.tsx'],
  ['src', 'app', 'legal', 'privacy', 'page.tsx'],
  ['src', 'components', 'gateway', 'ModelSquare.tsx'],
  ['src', 'components', 'gateway', 'PlaygroundClient.tsx'],
  ['src', 'components', 'dashboard', 'DashboardOverview.tsx'],
  ['src', 'components', 'dashboard', 'UsageExplorer.tsx'],
  ['src', 'components', 'dashboard', 'ApiKeysManager.tsx'],
];

/** The routes a visitor can call. */
const PUBLIC_ROUTES = [
  ['src', 'app', 'api', 'v1', 'models', 'route.ts'],
  ['src', 'app', 'api', 'v1', 'chat', 'completions', 'route.ts'],
  ['src', 'app', 'api', 'playground', 'route.ts'],
  ['src', 'app', 'api', 'usage', 'route.ts'],
  ['src', 'app', 'api', 'keys', 'route.ts'],
];

describe('no public page names a backend', () => {
  for (const segments of PUBLIC_PAGES) {
    const name = segments.join('/');
    it(name, () => {
      const source = read(...segments);
      const found = BACKENDS.filter((backend) => source.includes(backend));
      expect(found).toEqual([]);
    });
  }
});

describe('no public route names a backend', () => {
  for (const segments of PUBLIC_ROUTES) {
    const name = segments.join('/');
    it(name, () => {
      const source = read(...segments);
      const found = BACKENDS.filter((backend) => source.includes(backend));
      expect(found).toEqual([]);
    });
  }
});

describe('the response does not say which backend served the request', () => {
  const route = read('src', 'app', 'api', 'v1', 'chat', 'completions', 'route.ts');

  it('has no provider header', () => {
    expect(route).not.toMatch(/x-aether-provider/);
    expect(route).not.toMatch(/x-aether-upstream-model/);
  });

  it('still says when a different model answered', () => {
    // The substitution is worth knowing about. Which supplier answered is
    // not.
    expect(route).toMatch(/x-aether-substitute/);
  });
});

describe('the admin area does name the backends', () => {
  it('the operator manages the suppliers there', () => {
    // The admin dashboard is where a provider is added, so it has to name
    // them. It is behind the admin role and never indexed.
    const admin = read('src', 'components', 'admin', 'ProvidersManager.tsx');
    expect(admin).toMatch(/provider\.displayName/);
  });
});
