import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';
import { DEFAULT_PLAN_LIMITS, planCanUsePaidModels } from '@/lib/gateway/usage';
import { PLANS, getPlan, resolvePlanId } from '@/lib/billing/plans';

const repoRoot = path.resolve(__dirname, '..');
const read = (...p: string[]) => readFileSync(path.join(repoRoot, ...p), 'utf8');

/**
 * Plan gating.
 *
 * The free plan gives away ten million tokens when an account is created and
 * a million tokens a day after that. If a free account could point a metered
 * model at that allowance, the free tier would cost the operator money and
 * stop being free. These tests pin the rule and the places that enforce it.
 */

describe('the free plan reaches the free models only', () => {
  it('does not let the free plan call a metered model', () => {
    expect(planCanUsePaidModels('free')).toBe(false);
  });

  it('lets the paid plans call metered models', () => {
    expect(planCanUsePaidModels('pro')).toBe(true);
    expect(planCanUsePaidModels('business')).toBe(true);
  });

  it('treats an unknown plan as free', () => {
    // A plan that is not in the set must not be granted paid access by
    // default. Failing closed is the only safe direction.
    expect(planCanUsePaidModels('some-plan-we-never-launched')).toBe(false);
    expect(planCanUsePaidModels('')).toBe(false);
  });

  it('a renamed plan still resolves to what it meant', () => {
    // An account's plan is stored as a slug, so renaming a plan silently
    // downgrades everyone on it. The alias keeps the account whole.
    expect(resolvePlanId('team')).toBe('business');
    expect(getPlan('team').id).toBe('business');
    expect(planCanUsePaidModels('team')).toBe(true);
  });

  it('an unknown plan falls back to the free plan', () => {
    expect(getPlan('a-plan-that-never-existed').id).toBe('free');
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
  it('the free allowance is ten million at sign-up and a million a day', () => {
    expect(DEFAULT_PLAN_LIMITS.free.signup).toBe(10_000_000);
    expect(DEFAULT_PLAN_LIMITS.free.daily).toBe(1_000_000);
  });

  it('the free plan has no monthly cap', () => {
    // The free plan is a one-off grant and a daily ceiling. A monthly
    // allowance that resets would be a different promise.
    expect(DEFAULT_PLAN_LIMITS.free.tokens).toBeNull();
  });

  it('a plan caps tokens and nothing else', () => {
    // A limit on the number of calls would punish a caller who sends many
    // small requests over one who sends a few large ones, for the same spend.
    for (const limits of Object.values(DEFAULT_PLAN_LIMITS)) {
      expect(Object.keys(limits).sort()).toEqual(['daily', 'signup', 'tokens']);
    }
  });

  it('the plan catalogue carries no request allowance either', () => {
    for (const plan of PLANS) {
      expect(plan).not.toHaveProperty('monthlyRequests');
      expect(plan).not.toHaveProperty('monthlyMessages');
    }
  });

  it('the pricing page does not promise metered models on the free plan', () => {
    const pricing = read('src', 'app', 'pricing', 'page.tsx');
    // The table shows a dash for the free plan, and the free plan's own
    // card says the free models only.
    expect(pricing).toMatch(/reachesPaidModels \? `All \$\{paidModels\} metered models` : `All \$\{freeModels\} free models`/);
  });

  it('the daily ceiling is a guard, not an allowance', () => {
    // It must never be tighter than the monthly allowance it sits inside, or
    // the monthly number is a lie.
    for (const plan of PLANS) {
      if (plan.monthlyTokens === null || plan.dailyTokens === null) continue;
      expect(plan.dailyTokens).toBeLessThan(plan.monthlyTokens);
    }
  });
});

describe('the advertised price and the enforced ceiling cannot drift apart', () => {
  it('the pricing page reads the plan catalogue rather than its own numbers', () => {
    const pricing = read('src', 'app', 'pricing', 'page.tsx');

    // A hardcoded list of prices on the page is how the two drift apart.
    expect(pricing).toMatch(/from '@\/lib\/billing\/plans'/);
    expect(pricing).not.toMatch(/\$20/);
    expect(pricing).not.toMatch(/\$40/);
  });

  it('the landing page reads the same catalogue', () => {
    const landing = read('src', 'app', 'page.tsx');
    expect(landing).toMatch(/from '@\/lib\/billing\/plans'/);
  });

  it('the metering limits are derived from the plan catalogue', () => {
    const usage = read('src', 'lib', 'gateway', 'usage.ts');
    expect(usage).toMatch(/PLANS\.map/);
  });

  it('the seeded database rows carry the same allowances', () => {
    const seed = read('prisma', 'seed.mjs');
    const group = (value: number) => String(value).replace(/\B(?=(\d{3})+(?!\d))/g, '_');

    for (const plan of PLANS) {
      if (plan.monthlyTokens === null) {
        // The unlimited plan has no monthly cap, so there is no number to
        // match.
        expect(seed).toMatch(/monthlyTokens:\s*null/);
      } else {
        expect(seed).toMatch(new RegExp(`monthlyTokens:\\s*${group(plan.monthlyTokens)}`));
      }

      if (plan.signupTokens === null) {
        expect(seed).toMatch(/signupTokens:\s*null/);
      } else {
        expect(seed).toMatch(new RegExp(`signupTokens:\\s*${group(plan.signupTokens)}`));
      }

      if (plan.dailyTokens === null) {
        expect(seed).toMatch(/dailyTokens:\s*null/);
      } else {
        expect(seed).toMatch(new RegExp(`dailyTokens:\\s*${group(plan.dailyTokens)}`));
      }
    }
    // The request ceiling is gone from the seed as well as the schema.
    expect(seed).not.toMatch(/monthlyRequests/);
  });

  it('the plans are cheap enough to be worth signing up for', () => {
    // A guard on the price itself. If a plan gets expensive again, this
    // fails and someone has to look at it on purpose.
    const pro = PLANS.find((p) => p.id === 'pro');
    const business = PLANS.find((p) => p.id === 'business');

    expect(pro?.price).toBeLessThanOrEqual(5);
    expect(business?.price).toBeLessThanOrEqual(15);
  });

  it('the plans form a ladder, with the price and the allowance both rising', () => {
    for (let i = 1; i < PLANS.length; i++) {
      const previous = PLANS[i - 1];
      const current = PLANS[i];

      expect(current.price).toBeGreaterThan(previous.price);

      // The last plan has no monthly cap, so there is nothing to compare.
      if (previous.monthlyTokens !== null && current.monthlyTokens !== null) {
        expect(current.monthlyTokens).toBeGreaterThan(previous.monthlyTokens);
      }

      // The daily ceiling rises with the plan as well.
      if (previous.dailyTokens !== null && current.dailyTokens !== null) {
        expect(current.dailyTokens).toBeGreaterThan(previous.dailyTokens);
      }
    }
  });

  it('the rate limits rise with the plan', () => {
    for (let i = 1; i < PLANS.length; i++) {
      expect(PLANS[i].rateLimitPerMinute).toBeGreaterThan(PLANS[i - 1].rateLimitPerMinute);
      expect(PLANS[i].tokensPerMinute).toBeGreaterThan(PLANS[i - 1].tokensPerMinute);
    }
  });

  it('the free plan is generous enough to build something real', () => {
    const free = PLANS.find((p) => p.id === 'free');
    expect(free?.price).toBe(0);
    expect(free?.signupTokens).toBe(10_000_000);
    expect(free?.dailyTokens).toBe(1_000_000);
  });
});
