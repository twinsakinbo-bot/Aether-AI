/**
 * The plan catalogue.
 *
 * This is the single source of truth for what a plan costs and what it
 * allows. The pricing page, the landing page, the metering, and the seeded
 * database rows all read from here, so the price on the site is always the
 * price that is enforced.
 *
 * The model is simple on purpose. A plan buys tokens. Every plan reaches
 * every model in the catalogue, and the only things that differ are how many
 * tokens you get, how fast you may spend them, and what support you get.
 * A plan that also gated which models you could call would be selling
 * something other than tokens, and the pricing page would have to explain
 * two things at once.
 *
 * A plan carries up to three ceilings, and they do different jobs. The
 * monthly allowance is the billing unit. The sign-up grant is the one-off
 * budget a free account gets when it is created, so the free plan does not
 * need a card and does not need a budget that quietly resets every month.
 * The daily ceiling and the per-minute limits are the guard that keeps one
 * account from taking the service down for everyone else.
 */

export interface Plan {
  id: string;
  name: string;
  /** Price in dollars per month. */
  price: number;
  /** Price in dollars per year. Two months free. */
  yearlyPrice: number;
  period: string;
  description: string;
  features: string[];
  /** Token allowance for the month. Null means no monthly cap. */
  monthlyTokens: number | null;
  /**
   * The one-time grant an account gets when it is created.
   *
   * Null means the plan has no sign-up grant, which is every paid plan. The
   * free plan gives ten million tokens at sign-up and then a daily ceiling, so
   * an account can try the whole catalogue without a card and without a
   * budget that quietly resets every month.
   */
  signupTokens: number | null;
  /**
   * The token ceiling for one day.
   *
   * A burst guard rather than an allowance. It stops one account taking the
   * service down for everyone else in a single afternoon without stopping a
   * paying customer from using what they pay for over a month.
   */
  dailyTokens: number | null;
  /**
   * True when the plan may call a model that is not free.
   *
   * The free plan reaches the free models only. We resell inference, and a
   * free account pointing a paid model at its allowance would spend money
   * that nobody is going to bill for.
   */
  reachesPaidModels: boolean;
  /** Requests allowed per minute. */
  rateLimitPerMinute: number;
  /** Tokens allowed per minute. */
  tokensPerMinute: number;
  popular?: boolean;
}

/** Two months free on a yearly plan. */
function yearlyFor(monthlyPrice: number): number {
  return monthlyPrice * 10;
}

export const PLANS: Plan[] = [
  {
    id: 'free',
    name: 'Free',
    price: 0,
    yearlyPrice: 0,
    period: 'forever',
    description: 'Ten million tokens when you sign up, then a million a day.',
    features: [
      '10,000,000 tokens when you sign up',
      '1,000,000 tokens a day',
      'Every free model in the catalogue',
      'Streaming, tools and vision',
      'Automatic routing with "auto"',
      'Failover to the next backend',
    ],
    monthlyTokens: null,
    signupTokens: 10_000_000,
    dailyTokens: 1_000_000,
    reachesPaidModels: false,
    rateLimitPerMinute: 15,
    tokensPerMinute: 60_000,
  },
  {
    id: 'starter',
    name: 'Starter',
    price: 2,
    yearlyPrice: yearlyFor(2),
    period: 'month',
    description: 'For a side project or a prototype that runs every day.',
    features: [
      '10,000,000 tokens a month',
      '1,000,000 tokens a day',
      'Every model in the catalogue',
      'Streaming, tools and vision',
      'Automatic routing with "auto"',
      'Email support',
    ],
    monthlyTokens: 10_000_000,
    signupTokens: null,
    dailyTokens: 2_000_000,
    reachesPaidModels: true,
    rateLimitPerMinute: 30,
    tokensPerMinute: 150_000,
  },
  {
    id: 'pro',
    name: 'Pro',
    price: 5,
    yearlyPrice: yearlyFor(5),
    period: 'month',
    description: 'For an app that sends LLM calls every day.',
    features: [
      '30,000,000 tokens a month',
      '5,000,000 tokens a day',
      'Every model in the catalogue',
      'Automatic routing with "auto"',
      'Failover to the next backend',
      'Usage analytics',
      'Priority support',
    ],
    monthlyTokens: 30_000_000,
    signupTokens: null,
    dailyTokens: 5_000_000,
    reachesPaidModels: true,
    rateLimitPerMinute: 60,
    tokensPerMinute: 500_000,
    popular: true,
  },
  {
    id: 'business',
    name: 'Business',
    price: 15,
    yearlyPrice: yearlyFor(15),
    period: 'month',
    description: 'For a product that has outgrown the free allowance.',
    features: [
      '100,000,000 tokens a month',
      '20,000,000 tokens a day',
      'Everything in the Pro plan',
      'Higher rate limits',
      'Centralised billing',
    ],
    monthlyTokens: 100_000_000,
    signupTokens: null,
    dailyTokens: 20_000_000,
    reachesPaidModels: true,
    rateLimitPerMinute: 180,
    tokensPerMinute: 2_000_000,
  },
  {
    id: 'unlimited',
    name: 'Unlimited',
    price: 49,
    yearlyPrice: yearlyFor(49),
    period: 'month',
    description: 'No monthly token cap. The daily ceiling still applies.',
    features: [
      'Unlimited tokens a month',
      '50,000,000 tokens a day',
      'Everything in the Business plan',
      'The highest rate limits',
      'Early access to new models',
      'Dedicated support',
    ],
    monthlyTokens: null,
    signupTokens: null,
    dailyTokens: 50_000_000,
    reachesPaidModels: true,
    rateLimitPerMinute: 400,
    tokensPerMinute: 5_000_000,
  },
];

/**
 * Plans that were renamed.
 *
 * An account's plan is stored as a slug on the user row, so renaming a plan
 * silently downgrades everyone on it: the slug no longer matches a plan, the
 * allowance falls back to the free one, and the account loses what it was
 * paying for. The alias keeps an existing account on the plan it bought.
 */
const PLAN_ALIASES: Record<string, string> = {
  team: 'business',
};

/** Resolves a stored plan slug to the plan it means today. */
export function resolvePlanId(id: string): string {
  const slug = (id || '').trim().toLowerCase();
  return PLAN_ALIASES[slug] ?? slug;
}

export function getPlan(id: string): Plan {
  const slug = resolvePlanId(id);
  return PLANS.find((p) => p.id === slug) || PLANS[0];
}

/** The plan a new account starts on. */
export const DEFAULT_PLAN_ID = 'free';

/**
 * Returns the active plan id after enforcing subscription period expiration.
 * A paid plan whose `planCurrentPeriodEnd` has elapsed falls back to `'free'`.
 */
export function effectivePlanFor(
  plan: string | null | undefined,
  planCurrentPeriodEnd?: Date | string | null
): string {
  const resolved = resolvePlanId(plan || DEFAULT_PLAN_ID);
  if (resolved === DEFAULT_PLAN_ID) return DEFAULT_PLAN_ID;
  if (planCurrentPeriodEnd) {
    const endMs =
      planCurrentPeriodEnd instanceof Date
        ? planCurrentPeriodEnd.getTime()
        : new Date(planCurrentPeriodEnd).getTime();
    if (Number.isFinite(endMs) && endMs <= Date.now()) {
      return DEFAULT_PLAN_ID;
    }
  }
  return resolved;
}

/** The effective price per million tokens, which is what a plan is really selling. */
export function pricePerMillion(plan: Plan): number | null {
  if (!plan.monthlyTokens) return null;
  return Number(((plan.price * 1_000_000) / plan.monthlyTokens).toFixed(4));
}
