'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft, Check } from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import { PLANS } from '@/lib/billing/plans';

export default function PricingPage() {
  return (
    <div className="min-h-screen bg-[#fafafa] dark:bg-[#0a0a0a] text-slate-900 dark:text-[#ededed]">
      <header className="h-14 px-6 flex items-center justify-between border-b border-slate-200 dark:border-white/[0.06]">
        <Link href="/" className="flex items-center gap-2.5">
          <Logo size="sm" />
          <span className="text-sm font-semibold tracking-tight">Aether</span>
        </Link>
        <div className="flex items-center gap-4 text-sm">
          <Link
            href="/chat"
            className="text-slate-500 dark:text-[#8a8a8a] hover:text-slate-900 dark:hover:text-[#ededed] transition-colors"
          >
            Open app
          </Link>
          <Link
            href="/settings"
            className="text-slate-500 dark:text-[#8a8a8a] hover:text-slate-900 dark:hover:text-[#ededed] transition-colors"
          >
            Billing
          </Link>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-6 py-16">
        <div className="text-center mb-14">
          <h1 className="text-3xl sm:text-4xl font-medium tracking-tight mb-3">
            Simple, transparent pricing
          </h1>
          <p className="text-sm text-slate-500 dark:text-[#8a8a8a]">
            Start free. Upgrade when you need more.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {PLANS.map((plan) => (
            <div
              key={plan.id}
              className={`relative flex flex-col rounded-xl border p-6 ${
                plan.popular
                  ? 'border-slate-400 dark:border-white/25 bg-white dark:bg-[#111111]'
                  : 'border-slate-200 dark:border-white/[0.08] bg-[#fafafa] dark:bg-[#0a0a0a]'
              }`}
            >
              {plan.popular && (
                <span className="absolute -top-2.5 left-6 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider rounded-full bg-[#111111] dark:bg-[#ededed] text-white dark:text-[#0a0a0a]">
                  Popular
                </span>
              )}
              <h2 className="text-sm font-semibold mb-1">{plan.name}</h2>
              <p className="text-xs text-slate-500 dark:text-[#8a8a8a] mb-5">{plan.description}</p>
              <div className="flex items-baseline gap-1 mb-6">
                <span className="text-3xl font-medium">${plan.price}</span>
                <span className="text-xs text-slate-500 dark:text-[#8a8a8a]">/{plan.period}</span>
              </div>
              <ul className="space-y-2.5 mb-8 flex-1">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-2 text-xs text-slate-600 dark:text-[#b4b4b4]">
                    <Check className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
              <Link
                href="/settings"
                className={`w-full text-center px-4 py-2 rounded-lg text-sm font-medium transition-opacity ${
                  plan.popular
                    ? 'bg-[#111111] dark:bg-[#ededed] text-white dark:text-[#0a0a0a] hover:opacity-90'
                    : 'border border-slate-200 dark:border-white/[0.1] text-slate-700 dark:text-[#ededed] hover:bg-slate-100 dark:hover:bg-white/[0.04]'
                }`}
              >
                {plan.price === 0 ? 'Get started' : `Choose ${plan.name}`}
              </Link>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}