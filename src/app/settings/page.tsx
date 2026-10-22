'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, BookOpen, Check, KeyRound, Cpu, Terminal } from 'lucide-react';
import { GatewayShell } from '@/components/site/GatewayShell';
import { ThemeToggle } from '@/components/theme/ThemeToggle';
import { getUserProfile, saveUserProfile, UserProfile } from '@/lib/auth/user-context';
import { getBillingState, getPlan } from '@/lib/billing/billing';

/**
 * Account settings.
 *
 * A gateway account is small on purpose: a name, an email address, a plan, and
 * the keys that authenticate requests. Everything else that used to live here
 * belonged to a different product and has been removed.
 */

const PLACES = [
  {
    title: 'Models',
    href: '/models',
    icon: Cpu,
    what: 'The published catalogue, with the price and context window of every model.',
  },
  {
    title: 'Playground',
    href: '/playground',
    icon: Terminal,
    what: 'Send a request against the gateway without writing any code.',
  },
  {
    title: 'Docs',
    href: '/docs',
    icon: BookOpen,
    what: 'The endpoint, the request body, the headers, and the error codes.',
  },
];

export default function SettingsPage() {
  const [profile, setProfile] = useState<UserProfile>({
    name: '',
    email: '',
    isGuest: true,
  });
  const [planId, setPlanId] = useState('free');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setProfile(getUserProfile());
    setPlanId(getBillingState().planId);
  }, []);

  const plan = getPlan(planId);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    saveUserProfile({
      ...profile,
      name: profile.name.trim() || 'Guest',
      email: profile.email?.trim() || undefined,
      plan: planId,
    });
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  };

  const inputStyle: React.CSSProperties = {
    background: 'var(--bg-surface)',
    border: '1px solid var(--border-color)',
    color: 'var(--text-primary)',
  };

  return (
    <GatewayShell width="narrow">
      <div className="py-14 sm:py-20">
        {/* ------------------------------------------------------- heading */}
        <header className="flex items-start justify-between gap-6 mb-12">
          <div>
            <p
              className="text-[11px] font-mono uppercase tracking-wider mb-3"
              style={{ color: 'var(--accent)' }}
            >
              Settings
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight mb-3">
              Your account
            </h1>
            <p
              className="text-sm sm:text-base leading-relaxed max-w-[52ch]"
              style={{ color: 'var(--text-secondary)' }}
            >
              The details attached to your account, the plan it is on, and the
              keys that authenticate your requests.
            </p>
          </div>
          <div className="shrink-0">
            <ThemeToggle />
          </div>
        </header>

        <div className="space-y-12">
          {/* ---------------------------------------------------- profile */}
          <section>
            <h2
              className="text-[11px] font-mono uppercase tracking-wider mb-4"
              style={{ color: 'var(--text-muted)' }}
            >
              Profile
            </h2>
            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label
                  htmlFor="name"
                  className="block text-[13px] font-medium mb-2"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Display name
                </label>
                <input
                  id="name"
                  type="text"
                  value={profile.name}
                  onChange={(e) => setProfile({ ...profile, name: e.target.value })}
                  className="w-full rounded-xl px-3.5 py-2.5 text-sm transition-colors"
                  style={inputStyle}
                />
              </div>
              <div>
                <label
                  htmlFor="email"
                  className="block text-[13px] font-medium mb-2"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Email
                </label>
                <input
                  id="email"
                  type="email"
                  value={profile.email || ''}
                  onChange={(e) => setProfile({ ...profile, email: e.target.value })}
                  placeholder="you@example.com"
                  className="w-full rounded-xl px-3.5 py-2.5 text-sm transition-colors"
                  style={inputStyle}
                />
                <p className="text-[12px] mt-2" style={{ color: 'var(--text-muted)' }}>
                  This is the address the account signs in with. Changing it here
                  does not change the sign-in address on a connected account.
                </p>
              </div>

              <div className="flex items-center gap-3 pt-1">
                <button
                  type="submit"
                  className="px-4 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 hover:brightness-110"
                  style={{
                    background: 'var(--accent)',
                    color: 'var(--accent-contrast)',
                    boxShadow: '0 8px 24px -10px rgba(0, 102, 255, 0.7)',
                  }}
                >
                  Save changes
                </button>
                {saved && (
                  <span
                    className="text-[12.5px] flex items-center gap-1.5"
                    role="status"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    Saved
                  </span>
                )}
              </div>
            </form>
          </section>

          {/* ------------------------------------------------------- plan */}
          <section>
            <h2
              className="text-[11px] font-mono uppercase tracking-wider mb-4"
              style={{ color: 'var(--text-muted)' }}
            >
              Plan and billing
            </h2>
            <div
              className="aether-card p-5 flex flex-wrap items-center justify-between gap-4"
            >
              <div className="min-w-0">
                <span className="font-display text-[15px] font-semibold">
                  {plan.name} plan
                </span>
                <p
                  className="text-[12.5px] mt-1"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {plan.monthlyTokens === null
                    ? 'Unlimited tokens a month. Usage resets on the first of the month in UTC.'
                    : `${plan.monthlyTokens.toLocaleString('en-US')} tokens a month. Usage resets on the first of the month in UTC.`}
                </p>
              </div>
              <Link
                href="/billing"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-[13px] font-medium transition-all duration-200"
                style={{
                  background: 'var(--accent)',
                  color: 'var(--accent-contrast)',
                  boxShadow: '0 8px 24px -10px rgba(0, 102, 255, 0.7)',
                }}
              >
                Manage billing
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>
          </section>

          {/* --------------------------------------------------- api keys */}
          <section>
            <h2
              className="text-[11px] font-mono uppercase tracking-wider mb-4"
              style={{ color: 'var(--text-muted)' }}
            >
              API keys
            </h2>
            <div className="aether-card p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 mb-1.5">
                  <KeyRound
                    className="w-4 h-4 shrink-0"
                    style={{ color: 'var(--accent)' }}
                    aria-hidden="true"
                  />
                  <span className="font-display text-[15px] font-semibold">
                    Keys for your applications
                  </span>
                </div>
                <p
                  className="text-[12.5px] leading-relaxed max-w-[46ch]"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  A key authorises requests on behalf of your account and looks
                  like <code className="font-mono text-[12px]">aether_live_</code>{' '}
                  followed by a random secret. Only a hash is stored, so the
                  secret is shown once. Create one per application and revoke
                  them individually.
                </p>
              </div>
              <Link
                href="/dashboard/api-keys"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border text-[13px] font-medium transition-all duration-200"
                style={{
                  borderColor: 'var(--border-color)',
                  color: 'var(--text-primary)',
                  background: 'var(--bg-surface)',
                }}
              >
                Manage keys
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>
          </section>

          {/* ------------------------------------------------------ places */}
          <section>
            <h2
              className="text-[11px] font-mono uppercase tracking-wider mb-4"
              style={{ color: 'var(--text-muted)' }}
            >
              Where to go next
            </h2>
            <ul className="space-y-2.5">
              {PLACES.map((place) => {
                const Icon = place.icon;
                return (
                  <li key={place.href}>
                    <Link
                      href={place.href}
                      className="aether-card p-4 flex items-start gap-3.5"
                    >
                      <Icon
                        className="w-4 h-4 mt-0.5 shrink-0"
                        style={{ color: 'var(--accent)' }}
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="font-display text-[14px] font-semibold block mb-0.5">
                          {place.title}
                        </span>
                        <span
                          className="block text-[12.5px] leading-relaxed"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          {place.what}
                        </span>
                      </span>
                      <ArrowRight
                        className="w-4 h-4 mt-0.5 shrink-0"
                        style={{ color: 'var(--text-muted)' }}
                        aria-hidden="true"
                      />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      </div>
    </GatewayShell>
  );
}
