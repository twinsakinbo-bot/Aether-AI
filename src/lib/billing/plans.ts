export interface Plan {
  id: string;
  name: string;
  price: number;
  period: string;
  description: string;
  features: string[];
  monthlyMessages: number;
  monthlyTokens: number;
  popular?: boolean;
}

export const PLANS: Plan[] = [
  {
    id: 'free',
    name: 'Free',
    price: 0,
    period: 'forever',
    description: 'For trying the gateway out.',
    features: [
      '1,000,000 tokens per month',
      '1,000 requests per month',
      'Every free model in the catalogue',
      'Automatic model routing',
    ],
    monthlyMessages: 1_000,
    monthlyTokens: 1_000_000,
  },
  {
    id: 'pro',
    name: 'Pro',
    price: 20,
    period: 'month',
    description: 'For people shipping a product on top of the gateway.',
    features: [
      '10,000,000 tokens per month',
      '50,000 requests per month',
      'Every model, including metered ones',
      'Priority routing',
    ],
    monthlyMessages: 50_000,
    monthlyTokens: 10_000_000,
    popular: true,
  },
  {
    id: 'team',
    name: 'Team',
    price: 40,
    period: 'month',
    description: 'For teams that need shared capacity.',
    features: [
      '50,000,000 tokens per month',
      '500,000 requests per month',
      'Everything in Pro',
      'Centralised billing',
      'Usage analytics',
    ],
    monthlyMessages: 500_000,
    monthlyTokens: 50_000_000,
  },
];

export function getPlan(id: string): Plan {
  return PLANS.find((p) => p.id === id) || PLANS[0];
}