'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Check,
  CreditCard,
  KeyRound,
  LogOut,
  ShieldCheck,
  Sliders,
  Sparkles,
  User,
  Wallet,
} from 'lucide-react';
import { ThemeToggle } from '@/components/theme/ThemeToggle';
import { useDashboardSession } from './DashboardSessionProvider';
import { getUserProfile, saveUserProfile } from '@/lib/auth/user-context';
import { signOut } from '@/lib/supabase/client';

export function SettingsManager() {
  const session = useDashboardSession();
  const token = session.status === 'ready' ? session.token : null;

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [plan, setPlan] = useState('free');
  const [defaultModel, setDefaultModel] = useState('auto');
  const [defaultTemp, setDefaultTemp] = useState('0.7');
  const [telegramVerified, setTelegramVerified] = useState(false);
  const [bonusTokens, setBonusTokens] = useState(0);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const local = getUserProfile();
    setName(local.name || '');
    setEmail(local.email || '');
    try {
      const savedModel = localStorage.getItem('aether.pref.model');
      const savedTemp = localStorage.getItem('aether.pref.temperature');
      if (savedModel) setDefaultModel(savedModel);
      if (savedTemp) setDefaultTemp(savedTemp);
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;

    Promise.all([
      fetch('/api/me', { headers: { Authorization: `Bearer ${token}` } })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch('/api/wallet', { headers: { Authorization: `Bearer ${token}` } })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]).then(([meRes, walletRes]) => {
      if (cancelled) return;
      if (meRes?.data) {
        if (meRes.data.name) setName(meRes.data.name);
        if (meRes.data.email) setEmail(meRes.data.email);
        if (meRes.data.plan) setPlan(meRes.data.plan);
      }
      if (walletRes?.data) {
        setTelegramVerified(Boolean(walletRes.data.telegramVerified));
        setBonusTokens(walletRes.data.bonusTokens ?? 0);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const current = getUserProfile();
    saveUserProfile({
      ...current,
      name: name.trim() || 'Developer',
      email: email.trim() || undefined,
      plan,
    });
    try {
      localStorage.setItem('aether.pref.model', defaultModel);
      localStorage.setItem('aether.pref.temperature', defaultTemp);
    } catch {
      // Ignore
    }
    setSaved(true);
    setTimeout(() => setSaved(false), 1800);
  };

  return (
    <div className="space-y-8 pb-16">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-wider mb-1.5" style={{ color: '#42cf8c' }}>
            Account &amp; Workspace
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight">
            Settings
          </h1>
          <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
            Manage your developer profile, default model routing preferences, theme, and security.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <ThemeToggle />
          <button
            type="button"
            onClick={() => void signOut()}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-medium transition-colors hover:bg-[var(--bg-surface)]"
            style={{ borderColor: 'var(--border-color)', color: 'var(--text-secondary)' }}
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            Sign out
          </button>
        </div>
      </div>

      <div className="grid lg:grid-cols-[1.35fr_1fr] gap-6">
        {/* Left column: Profile & Gateway Defaults */}
        <form
          onSubmit={handleSave}
          className="rounded-2xl border p-5 sm:p-6 space-y-6"
          style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
        >
          <div className="flex items-center gap-2.5 pb-4 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
            <User className="w-4 h-4" style={{ color: '#42cf8c' }} aria-hidden="true" />
            <h2 className="font-display text-base font-semibold">Developer Profile &amp; Preferences</h2>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="settings-name" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                Display Name
              </label>
              <input
                id="settings-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                className="w-full rounded-xl border px-3.5 py-2.5 text-sm focus:outline-none"
                style={{
                  borderColor: 'var(--border-color)',
                  background: 'var(--bg-main)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>

            <div>
              <label htmlFor="settings-email" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                Account Email
              </label>
              <input
                id="settings-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border px-3.5 py-2.5 text-sm focus:outline-none"
                style={{
                  borderColor: 'var(--border-color)',
                  background: 'var(--bg-main)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>
          </div>

          <div className="pt-2 border-t space-y-4" style={{ borderColor: 'var(--border-subtle)' }}>
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4" style={{ color: '#42cf8c' }} aria-hidden="true" />
              <h3 className="text-sm font-semibold">Chat &amp; Playground Defaults</h3>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="pref-model" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                  Default Model
                </label>
                <input
                  id="pref-model"
                  type="text"
                  value={defaultModel}
                  onChange={(e) => setDefaultModel(e.target.value)}
                  placeholder="auto"
                  className="w-full rounded-xl border px-3.5 py-2.5 text-sm font-mono focus:outline-none"
                  style={{
                    borderColor: 'var(--border-color)',
                    background: 'var(--bg-main)',
                    color: 'var(--text-primary)',
                  }}
                />
                <p className="text-[11px] mt-1" style={{ color: 'var(--text-muted)' }}>
                  Use <code className="font-mono">auto</code> or any slug from <Link href="/models" className="underline">Models</Link>.
                </p>
              </div>

              <div>
                <label htmlFor="pref-temp" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                  Default Temperature ({defaultTemp})
                </label>
                <input
                  id="pref-temp"
                  type="range"
                  min={0}
                  max={2}
                  step={0.1}
                  value={defaultTemp}
                  onChange={(e) => setDefaultTemp(e.target.value)}
                  className="w-full mt-2 accent-[#42cf8c]"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              className="px-4 py-2.5 rounded-xl text-sm font-semibold transition-opacity hover:opacity-90"
              style={{ background: '#42cf8c', color: '#06120c' }}
            >
              Save preferences
            </button>
            {saved && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium" style={{ color: '#42cf8c' }}>
                <Check className="w-4 h-4" />
                Saved
              </span>
            )}
          </div>
        </form>

        {/* Right column: Account Status, Keys & Rewards */}
        <div className="space-y-4">
          <div
            className="rounded-2xl border p-5 space-y-3"
            style={{
              borderColor: 'rgba(66, 207, 140, 0.28)',
              background: 'linear-gradient(155deg, rgba(66, 207, 140, 0.1), var(--bg-surface))',
            }}
          >
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold" style={{ color: '#42cf8c' }}>
                <Sparkles className="w-4 h-4" />
                Rewards &amp; Bonus Pool
              </span>
              <span className="text-xs font-mono px-2 py-0.5 rounded-full border" style={{ borderColor: 'rgba(66, 207, 140, 0.3)', color: '#42cf8c' }}>
                {telegramVerified ? 'Telegram Verified' : '+50M Available'}
              </span>
            </div>
            <p className="text-2xl font-display font-semibold tabular-nums">
              +{bonusTokens.toLocaleString('en-US')} <span className="text-xs font-normal" style={{ color: 'var(--text-muted)' }}>bonus tokens</span>
            </p>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              Bonus tokens from Telegram verification (+50M) and referrals (+5M) are automatically added to your active Usage Quota.
            </p>
            <Link
              href="/dashboard/wallet"
              className="inline-flex items-center gap-1.5 text-xs font-semibold pt-1"
              style={{ color: '#42cf8c' }}
            >
              <Wallet className="w-3.5 h-3.5" />
              Open Wallet &amp; Referrals
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div
            className="rounded-2xl border p-5 space-y-3"
            style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4" style={{ color: '#42cf8c' }} />
                <h3 className="text-sm font-semibold">Gateway API Keys</h3>
              </div>
              <Link
                href="/dashboard/api-keys"
                className="text-xs font-medium inline-flex items-center gap-1"
                style={{ color: '#42cf8c' }}
              >
                Manage <ArrowRight className="w-3 h-3" />
              </Link>
            </div>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              Create and revoke <code className="font-mono">aether_live_...</code> bearer tokens for OpenAI SDKs, Anthropic SDKs, Cursor, and Claude Code.
            </p>
          </div>

          <div
            className="rounded-2xl border p-5 space-y-3"
            style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CreditCard className="w-4 h-4" style={{ color: '#42cf8c' }} />
                <h3 className="text-sm font-semibold">Current Plan: <span className="capitalize">{plan}</span></h3>
              </div>
              <Link
                href="/billing"
                className="text-xs font-medium inline-flex items-center gap-1"
                style={{ color: '#42cf8c' }}
              >
                Billing <ArrowRight className="w-3 h-3" />
              </Link>
            </div>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              View your monthly, daily, and sign-up token ceilings and rate-limit tiers.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
