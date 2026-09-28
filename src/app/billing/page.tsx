'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Check, Sparkles } from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import {
  PLANS,
  Plan,
  getBillingState,
  upgradePlan,
  cancelPlan,
  isStripeConfigured,
  BillingState,
} from '@/lib/billing/billing';
import { getUserProfile } from '@/lib/auth/user-context';

interface Entitlements {
  monthlyMessages: number;
  monthlyTokens: number;
  usedMessages: number;
  usedTokens: number;
}

export default function BillingPage() {
  const [state, setState] = useState<BillingState>({ planId: 'free', status: 'active', currentPeriodEnd: null });
  const [message, setMessage] = useState<string | null>(null);
  const [usage, setUsage] = useState<Entitlements | null>(null);

  useEffect(() => {
    setState(getBillingState());

    const userId = getUserProfile().id;
    if (userId) {
      fetch(`/api/usage?userId=${encodeURIComponent(userId)}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((json) => {
          if (json?.entitlements) setUsage(json.entitlements);
        })
        .catch(() => {});
    }
  }, []);

  const currentPlan = PLANS.find((p) => p.id === state.planId) || PLANS[0];

  const handleUpgrade = async (plan: Plan) => {
    setMessage(null);
    try {
      const res = await fetch('/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planId: plan.id }),
      });
      const json = await res.json();
      if (json.mode === 'demo') {
        setState(upgradePlan(plan.id));
        setMessage(json.message);
      } else if (json.error) {
        setMessage(json.error);
      }
    } catch {
      setState(upgradePlan(plan.id));
      setMessage('Plan updated locally (demo mode).');
    }
  };

  const handleCancel = () => {
    setState(cancelPlan());
    setMessage('Subscription canceled. You are back on the Free plan.');
  };

  return (
    <div className="min-h-screen bg-[#fafafa] dark:bg-[#0a0a0a] text-slate-900 dark:text-[#ededed]">
      <header className="h-14 px-6 flex items-center justify-between border-b border-slate-200 dark:border-white/[0.06]">
        <div className="flex items-center gap-3">
          <Link
            href="/settings"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-[#8a8a8a] dark:hover:text-[#ededed] hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <Logo size="sm" />
          <span className="text-sm font-semibold">Billing</span>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-6 py-10 space-y-8">
        {!isStripeConfigured() && (
          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 text-xs leading-relaxed">
            Demo mode: payments are simulated locally. Add <code>STRIPE_SECRET_KEY</code> and{' '}
            <code>NEXT_PUBLIC_STRIPE_ENABLED=true</code> for live billing.
          </div>
        )}

        {message && (
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs">
            {message}
          </div>
        )}

        <section className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111111] p-5">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-xs font-medium uppercase tracking-wider text-slate-400">
                Current plan
              </span>
              <div className="flex items-center gap-2 mt-1">
                <span className="text-lg font-semibold">{currentPlan.name}</span>
                {currentPlan.popular && <Sparkles className="w-4 h-4 text-slate-400" />}
              </div>
              {state.currentPeriodEnd && (
                <span className="text-xs text-slate-500 dark:text-[#8a8a8a]">
                  Renews {new Date(state.currentPeriodEnd).toLocaleDateString()}
                </span>
              )}
            </div>
            {currentPlan.id !== 'free' && (
              <button
                onClick={handleCancel}
                className="px-3 py-1.5 rounded-lg text-xs border border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-[#b4b4b4] hover:bg-slate-50 dark:hover:bg-white/[0.04] transition-colors"
              >
                Cancel plan
              </button>
            )}
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-xs font-medium uppercase tracking-wider text-slate-400">
            Available plans
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {PLANS.map((plan) => {
              const isCurrent = plan.id === currentPlan.id;
              return (
                <div
                  key={plan.id}
                  className={`flex flex-col rounded-xl border p-4 ${
                    isCurrent
                      ? 'border-slate-400 dark:border-white/25'
                      : 'border-slate-200 dark:border-white/[0.08]'
                  }`}
                >
                  <span className="text-sm font-semibold">{plan.name}</span>
                  <span className="text-xs text-slate-500 dark:text-[#8a8a8a] mb-3">
                    ${plan.price}/{plan.period}
                  </span>
                  <button
                    onClick={() => handleUpgrade(plan)}
                    disabled={isCurrent}
                    className={`mt-auto w-full px-3 py-2 rounded-lg text-xs font-medium transition-opacity ${
                      isCurrent
                        ? 'bg-slate-100 dark:bg-white/[0.06] text-slate-400 cursor-default'
                        : 'bg-[#111111] dark:bg-[#ededed] text-white dark:text-[#0a0a0a] hover:opacity-90'
                    }`}
                  >
                    {isCurrent ? (
                      <span className="flex items-center justify-center gap-1">
                        <Check className="w-3.5 h-3.5" /> Current
                      </span>
                    ) : (
                      'Upgrade'
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}