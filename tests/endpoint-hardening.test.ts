import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';
import { checkRateLimit, resetRateLimits } from '@/lib/security/rate-limiter';

const repoRoot = path.resolve(__dirname, '..');
const read = (...p: string[]) => readFileSync(path.join(repoRoot, ...p), 'utf8');

/**
 * Endpoint hardening.
 *
 * The gateway spends money on the caller's behalf, so every route that can
 * reach a provider is authenticated, rate limited, and careful about what it
 * puts in an error body. These assertions lock those guards in place so a new
 * route cannot quietly ship without them.
 */

describe('the gateway route is guarded', () => {
  const source = read('src', 'app', 'api', 'v1', 'chat', 'completions', 'route.ts');

  it('requires a gateway key', () => {
    expect(source).toMatch(/authenticateGatewayClient/);
    expect(source).toContain('invalid_api_key');
  });

  it('rate limits itself', () => {
    expect(source).toContain('checkRateLimit');
  });

  it('never returns a raw provider error to the client', () => {
    // A provider error body can carry the request payload, internal ids, and
    // occasionally credential fragments.
    expect(source).not.toMatch(/error:\s*error\.message/);
  });

  it('does not accept an identity from the request body', () => {
    // The key is the only identity. A body field would be a forgeable claim.
    expect(source).not.toMatch(/body\.userId/);
  });
});

describe('the admin routes are guarded', () => {
  const routes = [
    ['src', 'app', 'api', 'admin', 'providers', 'route.ts'],
    ['src', 'app', 'api', 'admin', 'providers', '[id]', 'route.ts'],
    ['src', 'app', 'api', 'admin', 'models', 'route.ts'],
    ['src', 'app', 'api', 'admin', 'models', '[id]', 'route.ts'],
    ['src', 'app', 'api', 'admin', 'catalog', 'sync', 'route.ts'],
  ];

  for (const segments of routes) {
    it(`${segments.join('/')} requires admin access`, () => {
      const source = read(...segments);
      expect(source).toContain('requireAdmin');
      expect(source).toContain('403');
    });
  }

  it('never returns a stored provider key', () => {
    for (const segments of routes) {
      const source = read(...segments);
      // A stored key must never come back out of the API.
      expect(source).not.toMatch(/data:\s*provider\b/);
    }
    const list = read('src', 'app', 'api', 'admin', 'providers', 'route.ts');
    expect(list).toContain('hasApiKey');
  });
});

describe('the account routes are guarded', () => {
  it('requires a session to read usage', () => {
    const source = read('src', 'app', 'api', 'usage', 'route.ts');
    expect(source).toContain('resolveSession');
    expect(source).toContain('status: 401');
  });

  it('requires a session to manage and edit key budgets', () => {
    const source = read('src', 'app', 'api', 'keys', 'route.ts');
    expect(source).toContain('resolveSession');
    expect(source).toContain('export async function PATCH');
    expect(source).toContain('status: 401');
  });

  it('requires auth for checkout so a plan can never attach to a guest', () => {
    const source = read('src', 'app', 'api', 'billing', 'checkout', 'route.ts');
    expect(source).toContain('requireAuth: true');
  });
});

describe('scheduled cron sync is fail-closed and non-leaking', () => {
  const cronRoute = read('src', 'app', 'api', 'cron', 'sync', 'route.ts');

  it('requires CRON_SECRET and uses timingSafeEqual', () => {
    expect(cronRoute).toContain('CRON_SECRET');
    expect(cronRoute).toContain('timingSafeEqual');
    expect(cronRoute).toContain('status: 503');
    expect(cronRoute).toContain('status: 401');
  });

  it('emits aggregate summary counts rather than raw perProvider details', () => {
    expect(cronRoute).not.toMatch(/perProvider,/);
    expect(cronRoute).not.toMatch(/error\.message/);
  });
});

describe('docs API explorer never persists user secrets and uses live catalog', () => {
  it('never writes entered API keys to browser storage', () => {
    const explorer = read('src', 'components', 'gateway', 'DocsTryIt.tsx');
    expect(explorer).not.toMatch(/localStorage/);
    expect(explorer).not.toMatch(/sessionStorage/);
  });

  it('has zero hardcoded placeholder model slugs and reads from the live catalog', () => {
    const explorer = read('src', 'components', 'gateway', 'DocsTryIt.tsx');
    expect(explorer).not.toContain('aether-llama-3-3-70b');
    expect(explorer).not.toContain('aether-qwen-2-5-coder-32b');
    expect(explorer).not.toContain('aether-gpt-4o-mini');
    expect(explorer).toContain('/api/v1/models');

    const docsPage = read('src', 'app', 'docs', 'page.tsx');
    expect(docsPage).toMatch(/export const dynamic = ['"]force-dynamic['"]/);
    expect(docsPage).toContain('listCatalog');
    expect(docsPage).toContain('initialModels={liveModels}');
  });
});

describe('coding workspace security and isolation', () => {
  it('authenticates and rate-limits /api/workspace', () => {
    const route = read('src', 'app', 'api', 'workspace', 'route.ts');
    expect(route).toContain('resolveSession');
    expect(route).toContain('checkRateLimit');
    expect(route).toContain('status: 401');
    expect(route).toContain('status: 429');
  });

  it('runs preview iframe strictly sandboxed without allow-same-origin', () => {
    const preview = read('src', 'components', 'workspace', 'PreviewPane.tsx');
    expect(preview).toContain('sandbox="allow-scripts"');
    expect(preview).not.toContain('allow-same-origin');
  });

  it('sources workspace models from live catalog without hardcoded placeholder slugs', () => {
    const page = read('src', 'app', 'code', 'page.tsx');
    const workspace = read('src', 'components', 'workspace', 'CodingWorkspace.tsx');
    expect(page).toContain('listCatalog');
    expect(workspace).toContain('/api/v1/models');
    expect(workspace).not.toContain('aether-llama-3-3-70b');
    expect(workspace).not.toContain('aether-gpt-4o-mini');
  });
});

describe('request guard policy', () => {
  beforeEach(() => {
    resetRateLimits();
  });

  it('keys limits per-label so one route cannot exhaust another', () => {
    expect(checkRateLimit('gateway:1.2.3.4', 5).allowed).toBe(true);
    expect(checkRateLimit('checkout:1.2.3.4', 5).allowed).toBe(true);
  });

  it('enforces the cap for a given label', () => {
    for (let i = 0; i < 3; i++) checkRateLimit('gateway:9.9.9.9', 3);
    expect(checkRateLimit('gateway:9.9.9.9', 3).allowed).toBe(false);
  });
});

describe('security headers', () => {
  const config = read('next.config.ts');

  it('sets a content security policy', () => {
    expect(config).toContain('Content-Security-Policy');
    expect(config).toMatch(/default-src 'self'/);
  });

  it('forbids framing and object embedding', () => {
    expect(config).toMatch(/frame-ancestors 'none'/);
    expect(config).toMatch(/object-src 'none'/);
  });

  it('sets nosniff, referrer policy, and HSTS', () => {
    expect(config).toContain('nosniff');
    expect(config).toContain('Referrer-Policy');
    expect(config).toContain('Strict-Transport-Security');
  });

  it('hides the framework version', () => {
    expect(config).toContain('poweredByHeader: false');
  });
});

describe('error boundaries exist', () => {
  it('has a global and a route-level boundary', () => {
    expect(() => read('src', 'app', 'global-error.tsx')).not.toThrow();
    expect(() => read('src', 'app', 'error.tsx')).not.toThrow();
    expect(() => read('src', 'app', 'not-found.tsx')).not.toThrow();
  });
});
