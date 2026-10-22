/**
 * The plan catalogue.
 *
 * This is the single source of truth for what a plan costs and what it
 * allows. The pricing page, the landing page, the metering, and the seeded
 * database rows all read from here, so the price on the site is always the
 * price that is enforced.
 *
 * The numbers are deliberately generous for what they cost. A gateway
 * resells inference, and the upstream providers discount heavily at volume,
 * so a plan can carry a lot of tokens for a small monthly fee. The free
 * plan is the thing that matters most: a million tokens a month, with no
 * card and no trial clock, is enough to build and ship something real.
 */

export interface Plan {
  id: string;
  name: string;
  /** Price in dollars per month. */
  price: number;
  period: string;
  description: string;
  features: string[];
  /** Token allowance for the month. This is the only limit a plan carries. */
  monthlyTokens: number;
  /** True when the plan may call a model that is not free. */
  reachesPaidModels: boolean;
  popular?: boolean;
}

export const PLANS: Plan[] = [
  {
    id: 'free',
    name: 'Free',
    price: 0,
    period: 'forever',
    description: 'A million tokens a month, with no card.',
    features: [
      '1,000,000 tokens per month',
      'Every free model in the catalogue',
      'Automatic routing with "auto"',
      'Failover to the next backend',
    ],
    monthlyTokens: 1_000_000,
    reachesPaidModels: false,
  },
  {
    id: 'starter',
    name: 'Starter',
    price: 2,
    period: 'month',
    description: 'For a script or a side project that runs every day.',
    features: [
      '2,500,000 tokens per month',
      'Every model, including the metered ones',
      'Your base URL, your key, and your model ids stay the same',
    ],
    monthlyTokens: 2_500_000,
    reachesPaidModels: true,
  },
  {
    id: 'pro',
    name: 'Pro',
    price: 5,
    period: 'month',
    description: 'For an app that sends LLM calls every day.',
    features: [
      '5,000,000 tokens per month',
      'Everything in the Starter plan',
      'Priority routing',
    ],
    monthlyTokens: 5_000_000,
    reachesPaidModels: true,
    popular: true,
  },
  {
    id: 'business',
    name: 'Business',
    price: 15,
    period: 'month',
    description: 'For a product that has outgrown the free allowance.',
    features: [
      '25,000,000 tokens per month',
      'Everything in the Pro plan',
      'Usage analytics',
    ],
    monthlyTokens: 25_000_000,
    reachesPaidModels: true,
  },
  {
    id: 'enterprise',
    name: 'Enterprise',
    price: 49,
    period: 'month',
    description: 'For a service with real traffic behind it.',
    features: [
      '100,000,000 tokens per month',
      'Everything in the Business plan',
      'Centralised billing',
      'Dedicated support',
    ],
    monthlyTokens: 100_000_000,
    reachesPaidModels: true,
  },
];

/**
 * Plans that were renamed.
 *
 * An account's plan is stored as a slug on the user row, so renaming a plan
 * silently downgrades everyone on it: the slug no longer matches a plan, the
 * allowance falls back to the free one, and the account loses access to the
 * metered models. The alias keeps an existing account on the plan it was
 * paying for.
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
