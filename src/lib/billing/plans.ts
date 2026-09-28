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
    description: 'For trying Aether out.',
    features: [
      'Access to the standard model',
      '30 messages per hour',
      'Up to 5 saved conversations',
      'File attachments',
    ],
    monthlyMessages: 1000,
    monthlyTokens: 200_000,
  },
  {
    id: 'pro',
    name: 'Pro',
    price: 20,
    period: 'month',
    description: 'For individuals who use Aether daily.',
    features: [
      'Access to all specialized models',
      'Higher rate limits',
      'Unlimited conversations',
      'Canvas & artifacts',
      'Priority support',
    ],
    monthlyMessages: 10_000,
    monthlyTokens: 5_000_000,
    popular: true,
  },
  {
    id: 'team',
    name: 'Team',
    price: 40,
    period: 'month',
    description: 'For teams that need shared capacity.',
    features: [
      'Everything in Pro',
      'Centralized billing',
      'Higher token ceiling',
      'Usage analytics',
      'Dedicated support',
    ],
    monthlyMessages: 50_000,
    monthlyTokens: 25_000_000,
  },
];

export function getPlan(id: string): Plan {
  return PLANS.find((p) => p.id === id) || PLANS[0];
}