import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';
import { DEFAULT_PLAN_LIMITS, planCanUsePaidModels } from '@/lib/gateway/usage';

const repoRoot = path.resolve(__dirname, '..');
const read = (...p: string[]) => readFileSync(path.join(repoRoot, ...p), 'utf8');

/**
 * Plan gating.
 *
 * The free plan gives away a million tokens a month. If a free account could
 * point a metered model at that allowance, the free tier would cost the
 * operator money and stop being free. These tests pin the rule and the places
 * that enforce it.
 */

describe('the free plan reaches the free models only', () => {
  it('does not let the free plan call a metered model', () => {
    expect(planCanUsePaidModels('free')).toBe(false);
  });

  it('lets the paid plans call metered models', () => {
    expect(planCanUsePaidModels('pro')).toBe(true);
    expect(planCanUsePaidModels('team')).toBe(true);
  });

  it('treats an unknown plan as free', () => {
    // A plan that is not in the set must not be granted paid access by
    // default. Failing closed is the only safe direction.
    expect(planCanUsePaidModels('enterprise')).toBe(false);
    expect(planCanUsePaidModels('')).toBe(false);
  });
});

describe('the gateway enforces the gate before it spends anything', () => {
  it('refuses a metered model on the free plan', () => {
    const route = read('src', 'app', 'api', 'v1', 'chat', 'completions', 'route.ts');
    expect(route).toMatch(/planCanUsePaidModels/);
    expect(route).toMatch(/model_upgrade_required/);
  });

  it('checks the gate before the quota check', () => {
    const route = read('src', 'app', 'api', 'v1', 'chat', 'completions', 'route.ts');
    // Match the call sites, not the import statement at the top of the file.
    const gate = route.indexOf("code: 'model_upgrade_required'");
    const quota = route.indexOf('await checkQuota(');
    expect(gate).toBeGreaterThan(-1);
    expect(quota).toBeGreaterThan(gate);
  });

  it('the playground enforces it too', () => {
    const route = read('src', 'app', 'api', 'playground', 'route.ts');
    expect(route).toMatch(/planCanUsePaidModels/);
  });
});

describe('automatic routing respects the plan', () => {
  it('only considers free models when the plan prefers free', () => {
    const router = read('src', 'lib', 'gateway', 'router.ts');
    expect(router).toMatch(/input\.prefersFree \? \{ isFree: true \}/);
  });

  it('the gateway asks for free models on the free plan', () => {
    const route = read('src', 'app', 'api', 'v1', 'chat', 'completions', 'route.ts');
    expect(route).toMatch(/prefersFree: plan === 'free'/);
  });
});

describe('the plan limits the pages advertise are the ones enforced', () => {
  it('the free allowance is a million tokens and a thousand requests', () => {
    expect(DEFAULT_PLAN_LIMITS.free.tokens).toBe(1_000_000);
    expect(DEFAULT_PLAN_LIMITS.free.requests).toBe(1_000);
  });

  it('the pricing page does not promise metered models on the free plan', () => {
    const pricing = read('src', 'app', 'pricing', 'page.tsx');
    expect(pricing).toMatch(/Not included/);
  });
});
