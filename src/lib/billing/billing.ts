import { Plan, PLANS, getPlan } from './plans';

export interface BillingState {
  planId: string;
  status: 'active' | 'canceled' | 'past_due';
  currentPeriodEnd: string | null;
}

const DEFAULT_STATE: BillingState = {
  planId: 'free',
  status: 'active',
  currentPeriodEnd: null,
};

const STORAGE_KEY = 'aether_billing';

export function isStripeConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_STRIPE_ENABLED === 'true');
}

export function getBillingState(): BillingState {
  if (typeof window === 'undefined') return DEFAULT_STATE;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) return { ...DEFAULT_STATE, ...JSON.parse(saved) };
  } catch {
    // Ignore
  }
  return DEFAULT_STATE;
}

export function saveBillingState(state: BillingState): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore
  }
}

export function getCurrentPlan(): Plan {
  return getPlan(getBillingState().planId);
}

export function upgradePlan(planId: string): BillingState {
  const next: BillingState = {
    planId,
    status: 'active',
    currentPeriodEnd:
      planId === 'free'
        ? null
        : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
  };
  saveBillingState(next);
  return next;
}

export function cancelPlan(): BillingState {
  const current = getBillingState();
  const next: BillingState = { ...current, planId: 'free', status: 'canceled', currentPeriodEnd: null };
  saveBillingState(next);
  return next;
}

export { PLANS, getPlan };
export type { Plan };