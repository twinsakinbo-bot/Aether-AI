'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Send,
  Copy,
  Check,
  ArrowUpRight,
  ShieldCheck,
  Users,
  CheckCircle2,
  AlertCircle,
  Zap,
  CalendarCheck,
  Ticket,
} from 'lucide-react';
import { useDashboardSession } from './DashboardSessionProvider';
import type { WalletState } from '@/lib/gateway/wallet';

function formatTokens(n: number): string {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return n.toLocaleString();
}

export function RewardsManager() {
  const session = useDashboardSession();
  const token = session.status === 'ready' ? session.token : null;

  const [state, setState] = useState<WalletState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Referral state
  const [referralInput, setReferralInput] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Telegram verification state
  const [telegramHandle, setTelegramHandle] = useState('');
  const [verificationCode, setVerificationCode] = useState('');

  // Daily bonus claim state
  const [dailyClaimed, setDailyClaimed] = useState(false);

  // Quest reward code redemption. The bot can redeem a code in chat, but the
  // site needs its own input so a code earned anywhere can be spent here.
  const [redeemInput, setRedeemInput] = useState('');
  const [redeeming, setRedeeming] = useState(false);

  useEffect(() => {
    try {
      const lastClaim = localStorage.getItem('aether.daily_claim_date');
      const today = new Date().toISOString().slice(0, 10);
      if (lastClaim === today) {
        setDailyClaimed(true);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    const pendingRef =
      typeof window !== 'undefined' ? localStorage.getItem('aether.pending_referral') : null;
    if (pendingRef) setReferralInput(pendingRef);
    if (!token) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    Promise.all([
      fetch('/api/wallet', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      }).then((res) => res.json()),
      fetch('/api/quests', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      })
        .then((res) => (res.ok ? res.json() : null))
        .catch(() => null),
    ])
      .then(async ([payload, questsPayload]) => {
        if (cancelled) return;
        if (questsPayload?.data && typeof questsPayload.data.dailyCheckedInToday === 'boolean') {
          setDailyClaimed(questsPayload.data.dailyCheckedInToday);
          try {
            const today = new Date().toISOString().slice(0, 10);
            if (questsPayload.data.dailyCheckedInToday) {
              localStorage.setItem('aether.daily_claim_date', today);
            } else {
              localStorage.removeItem('aether.daily_claim_date');
            }
          } catch {
            // Ignore storage errors
          }
        }
        if (payload?.data) {
          setState(payload.data);
          setVerificationCode(payload.data.telegramVerificationCode || '');

          if (pendingRef && !payload.data.hasRedeemedReferral) {
            try {
              const redeemRes = await fetch('/api/wallet', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({
                  action: 'redeem_referral',
                  referralCode: pendingRef,
                }),
              });
              const redeemPayload = await redeemRes.json();
              if (!cancelled && redeemRes.ok && redeemPayload?.data) {
                setState(redeemPayload.data);
                setReferralInput('');
                localStorage.removeItem('aether.pending_referral');
                setSuccess(
                  'Referral code redeemed. +5,000,000 bonus tokens added to your balance.'
                );
              }
            } catch {
              // Retry manually
            }
          }
        } else if (payload?.error) {
          setError(payload.error);
        }
      })
      .catch(() => {
        if (!cancelled) setError('Could not load rewards status.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  // Poll wallet state while unverified so Telegram bot action updates automatically
  useEffect(() => {
    if (!token || !state || state.telegramVerified) return;
    let cancelled = false;
    const interval = setInterval(async () => {
      try {
        const res = await fetch('/api/wallet', {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        if (cancelled) return;
        const payload = await res.json();
        if (!cancelled && payload?.data?.telegramVerified) {
          setState(payload.data);
          setSuccess(
            'Telegram verified via @Aether_AI_Gateway_Bot. +50,000,000 bonus tokens unlocked on your account.'
          );
        }
      } catch {
        // Transient poll error
      }
    }, 5000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [token, state]);

  const copyText = (key: string, value: string) => {
    navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const authHeaders = (): Record<string, string> => ({
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  });

  const handleVerifyTelegram = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setBusyAction('telegram');
    try {
      const res = await fetch('/api/wallet', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          action: 'verify_telegram',
          telegramHandle,
          verificationCode,
        }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || 'Telegram verification failed.');
      setState(payload.data);
      setSuccess('Telegram verified. +50,000,000 bonus tokens unlocked on your account.');
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleRedeemReferral = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setBusyAction('referral');
    try {
      const res = await fetch('/api/wallet', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          action: 'redeem_referral',
          referralCode: referralInput,
        }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || 'Could not redeem referral code.');
      setState(payload.data);
      setReferralInput('');
      if (typeof window !== 'undefined') {
        localStorage.removeItem('aether.pending_referral');
      }
      setSuccess('Referral code redeemed. +5,000,000 bonus tokens added to your balance.');
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleRedeemQuestCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = redeemInput.trim().toUpperCase();
    if (!code) return;
    setError(null);
    setSuccess(null);
    setRedeeming(true);
    try {
      const res = await fetch('/api/quests', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ action: 'redeem_code', code }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(payload?.error || 'That code could not be redeemed.');
      }
      setRedeemInput('');
      const tokens = payload?.data?.tokens ?? 0;
      setSuccess(
        tokens > 0
          ? `Code redeemed. ${tokens.toLocaleString('en-US')} tokens added to your balance.`
          : 'Code redeemed.'
      );
      // Refresh the wallet so the new balance shows without a reload.
      const walletRes = await fetch('/api/wallet', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const walletPayload = await walletRes.json().catch(() => ({}));
      if (walletPayload?.data) setState(walletPayload.data);
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setRedeeming(false);
    }
  };

  const handleClaimDaily = async () => {
    if (dailyClaimed) return;
    setError(null);
    setSuccess(null);
    setBusyAction('daily');
    try {
      const res = await fetch('/api/quests', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ action: 'claim_daily' }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(payload?.error || 'The daily bonus could not be claimed.');
      }
      setDailyClaimed(true);
      const today = new Date().toISOString().slice(0, 10);
      try {
        localStorage.setItem('aether.daily_claim_date', today);
      } catch {
        // Ignore
      }
      const tokens = payload?.data?.tokens;
      const unredeemedCode =
        typeof payload?.data?.code === 'object' && payload?.data?.code?.code
          ? String(payload.data.code.code)
          : null;
      if (payload?.data?.alreadyClaimed) {
        setDailyClaimed(true);
      } else if (unredeemedCode && typeof tokens !== 'number') {
        setRedeemInput(unredeemedCode);
        setSuccess(
          `Daily bonus code issued (${unredeemedCode}). Click "Redeem code" to credit it to your balance.`
        );
      } else {
        setSuccess(
          `Daily bonus claimed. ${(tokens ?? 0).toLocaleString()} tokens added to your balance.`
        );
        // Refresh the balance so the grant is visible, not just claimed.
        const walletRes = await fetch('/api/wallet', {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        const walletPayload = await walletRes.json().catch(() => ({}));
        if (walletPayload?.data) setState(walletPayload.data);
      }
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setBusyAction(null);
    }
  };

  const referralUrl =
    typeof window !== 'undefined' && state?.referralCode
      ? `${window.location.origin}/login?ref=${state.referralCode}`
      : `https://aether.build/login?ref=${state?.referralCode || 'AETHER'}`;

  return (
    <div className="space-y-6 pb-16">
      {/* Header Summary */}
      <div className="aether-card p-6 sm:p-7">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-mono text-[var(--fg-muted)]">
              Developer rewards
            </p>
            <h1 className="mt-1 font-display text-2xl sm:text-3xl font-medium tracking-[-0.02em] text-[var(--fg)]">
              Free rewards
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--fg-muted)]">
              Unlock token grants by verifying your Telegram handle, inviting developers, or claiming daily build bonuses
            </p>
          </div>

          <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-main)] px-5 py-3.5 shrink-0">
            <div className="text-xs text-[var(--fg-muted)]">
              Bonus pool
            </div>
            <div className="mt-1 font-display text-2xl font-medium tabular-nums text-[var(--fg)]">
              {loading ? '—' : formatTokens(state?.bonusTokens ?? 0)}
              <span className="text-xs font-normal ml-1.5 text-[var(--fg-muted)]">tokens</span>
            </div>
          </div>
        </div>
      </div>

      {/* Status Messages */}
      {error && (
        <div className="flex items-center gap-3 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-subtle)] px-4 py-3 text-sm text-[var(--danger)]">
          <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="flex items-center gap-3 rounded-xl border border-[var(--success)]/40 bg-[var(--success-subtle)] px-4 py-3 text-sm text-[var(--success)]">
          <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
          <span>{success}</span>
        </div>
      )}

      {/* Primary Rewards Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* 1. Telegram Verification Bonus */}
        <div className="aether-card flex flex-col justify-between p-6 sm:p-7">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-[var(--fg-muted)]">
                <Send className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                <span>Telegram verification</span>
              </div>
              <span className="font-mono text-xs text-[var(--accent)] tabular-nums">
                +50M tokens
              </span>
            </div>

            <h2 className="mt-3 font-display text-lg font-medium text-[var(--fg)]">
              Telegram verification bonus
            </h2>
            <p className="mt-1.5 text-xs sm:text-sm leading-relaxed text-[var(--fg-muted)]">
              Verify your handle via our bot and join announcements to unlock{' '}
              <span className="font-medium text-[var(--fg)]">50M bonus tokens</span>.
            </p>

            {state?.telegramVerified ? (
              <div className="mt-5 rounded-xl border border-[var(--success)]/30 bg-[var(--success-subtle)] p-4">
                <div className="flex items-center gap-2 text-sm font-medium text-[var(--success)]">
                  <ShieldCheck className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                  Telegram verified ({state.telegramUsername || '@verified'})
                </div>
                <p className="mt-1 text-xs text-[var(--fg-muted)]">
                  50,000,000 tokens are active in your reserve pool
                </p>
                {state.telegramVerifiedAt && (
                  <p className="mt-2 text-xs font-mono text-[var(--fg-subtle)]">
                    Verified on {new Date(state.telegramVerifiedAt).toLocaleDateString()}
                  </p>
                )}
              </div>
            ) : (
              <form onSubmit={handleVerifyTelegram} className="mt-5 space-y-4">
                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-main)] p-4 text-xs space-y-3">
                  <div className="flex items-center justify-between text-[var(--fg-muted)]">
                    <span className="font-medium">1. Channel</span>
                    <a
                      href="https://t.me/AetherGateway"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-[var(--accent)] hover:underline"
                    >
                      Join @AetherGateway <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                    </a>
                  </div>
                  <div className="flex items-center justify-between text-[var(--fg-muted)]">
                    <span className="font-medium">2. Gateway bot</span>
                    <a
                      href={`https://t.me/Aether_AI_Gateway_Bot?start=${encodeURIComponent(state?.telegramVerificationCode || 'TG-AETHER')}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-[var(--accent)] hover:underline"
                    >
                      Open @Aether_AI_Gateway_Bot <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                    </a>
                  </div>
                  <div>
                    <span className="text-xs text-[var(--fg-muted)] block mb-1.5">
                      Verification code
                    </span>
                    <div className="flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-xs text-[var(--fg)]">
                      <span className="font-medium">{state?.telegramVerificationCode || 'TG-AETHER'}</span>
                      <button
                        type="button"
                        onClick={() =>
                          copyText('tg-code', state?.telegramVerificationCode || 'TG-AETHER')
                        }
                        className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:opacity-80"
                      >
                        {copiedKey === 'tg-code' ? (
                          <>
                            <Check className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" /> Copied
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" /> Copy code
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="rewards-tg-handle"
                      className="block text-xs font-medium text-[var(--fg-muted)] mb-1.5"
                    >
                      Telegram handle
                    </label>
                    <input
                      id="rewards-tg-handle"
                      type="text"
                      required
                      placeholder="@yourusername"
                      value={telegramHandle}
                      onChange={(e) => setTelegramHandle(e.target.value)}
                      className="w-full h-10 rounded-lg border border-[var(--border)] bg-[var(--bg-main)] px-3 text-xs text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="rewards-tg-code"
                      className="block text-xs font-medium text-[var(--fg-muted)] mb-1.5"
                    >
                      Verification code
                    </label>
                    <input
                      id="rewards-tg-code"
                      type="text"
                      required
                      placeholder="TG-XXXXXX"
                      value={verificationCode}
                      onChange={(e) => setVerificationCode(e.target.value)}
                      className="w-full h-10 rounded-lg border border-[var(--border)] bg-[var(--bg-main)] px-3 font-mono text-xs text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busyAction === 'telegram'}
                  className="btn btn-primary btn-md w-full"
                >
                  <ShieldCheck className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                  {busyAction === 'telegram' ? 'Verifying' : 'Verify and claim 50M tokens'}
                </button>
              </form>
            )}
          </div>

          <div className="mt-6 border-t border-[var(--border-subtle)] pt-3 text-xs text-[var(--fg-subtle)]">
            Messages sent to @Aether_AI_Gateway_Bot sync automatically
          </div>
        </div>

        {/* 2. Developer Referral Program */}
        <div className="aether-card flex flex-col justify-between p-6 sm:p-7">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-[var(--fg-muted)]">
                <Users className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                <span>Developer referrals</span>
              </div>
              <span className="font-mono text-xs tabular-nums text-[var(--fg-muted)]">
                {state?.referralCount ?? 0} referred
              </span>
            </div>

            <h2 className="mt-3 font-display text-lg font-medium text-[var(--fg)]">Referral program</h2>
            <p className="mt-1.5 text-xs sm:text-sm leading-relaxed text-[var(--fg-muted)]">
              Invite builders to Aether. Both accounts receive{' '}
              <span className="font-medium text-[var(--fg)]">5,000,000 bonus tokens</span> when they join.
            </p>

            <div className="mt-5 space-y-4">
              <div>
                <span className="text-xs font-medium text-[var(--fg-muted)] block mb-1.5">
                  Your referral code
                </span>
                <div className="flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--bg-main)] px-3.5 h-10">
                  <span className="font-mono text-sm font-medium text-[var(--fg)]">
                    {state?.referralCode || 'AETHER'}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText('ref-code', state?.referralCode || '')}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent)] hover:opacity-80"
                  >
                    {copiedKey === 'ref-code' ? (
                      <>
                        <Check className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" /> Copy code
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div>
                <span className="text-xs font-medium text-[var(--fg-muted)] block mb-1.5">
                  Invite link
                </span>
                <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg-main)] px-3.5 h-10">
                  <span className="truncate font-mono text-xs text-[var(--fg-muted)]">
                    {referralUrl}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText('ref-link', referralUrl)}
                    className="shrink-0 text-xs font-medium text-[var(--accent)] hover:opacity-80"
                  >
                    {copiedKey === 'ref-link' ? 'Copied' : 'Copy link'}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-6 border-t border-[var(--border)] pt-4">
            {state?.hasRedeemedReferral ? (
              <div className="flex items-center gap-2 text-xs font-medium text-[var(--success)]">
                <CheckCircle2 className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                Referral welcome bonus claimed (+5,000,000 tokens)
              </div>
            ) : (
              <form onSubmit={handleRedeemReferral} className="space-y-2">
                <label
                  htmlFor="rewards-ref-input"
                  className="block text-xs font-medium text-[var(--fg-muted)]"
                >
                  Redeem a friend&apos;s referral code
                </label>
                <div className="flex gap-2">
                  <input
                    id="rewards-ref-input"
                    type="text"
                    placeholder="AETHER-XXXXXX"
                    value={referralInput}
                    onChange={(e) => setReferralInput(e.target.value.toUpperCase())}
                    className="w-full h-10 rounded-lg border border-[var(--border)] bg-[var(--bg-main)] px-3 font-mono text-xs text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:border-[var(--accent)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={busyAction === 'referral' || !referralInput.trim()}
                    className="btn shrink-0"
                  >
                    {busyAction === 'referral' ? 'Claiming' : 'Claim 5M'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>

        {/* 3. Quest Reward Code Redemption */}
        <div className="aether-card flex flex-col justify-between p-6 sm:p-7">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-[var(--fg-muted)]">
                <Ticket className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                <span>Quest rewards</span>
              </div>
              <span className="font-mono text-xs text-[var(--fg-muted)]">
                Single-use code
              </span>
            </div>

            <h2 className="mt-3 font-display text-lg font-medium text-[var(--fg)]">Redeem a reward code</h2>
            <p className="mt-1.5 text-xs sm:text-sm leading-relaxed text-[var(--fg-muted)]">
              Finish a Telegram quest for a code prefixed with{' '}
              <span className="font-mono text-[var(--fg)]">AETHR-</span> and enter it below.
            </p>

            <form onSubmit={handleRedeemQuestCode} className="mt-5 space-y-3">
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  value={redeemInput}
                  onChange={(e) => setRedeemInput(e.target.value.toUpperCase())}
                  placeholder="AETHR-XXXXXX"
                  aria-label="Quest reward code"
                  spellCheck={false}
                  autoComplete="off"
                  className="min-w-0 flex-1 h-10 rounded-lg border border-[var(--border)] bg-[var(--bg-main)] px-3 font-mono text-sm text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:border-[var(--accent)] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={redeeming || !redeemInput.trim()}
                  className="btn btn-primary shrink-0"
                >
                  {redeeming ? 'Redeeming' : 'Redeem code'}
                </button>
              </div>
              <p className="text-xs text-[var(--fg-subtle)]">
                Codes generated by the Telegram bot also work here
              </p>
            </form>
          </div>
        </div>

        {/* 4. Daily Claim & Playground Milestones */}
        <div className="aether-card flex flex-col justify-between p-6 sm:p-7">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-[var(--fg-muted)]">
                <CalendarCheck className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                <span>Daily grant</span>
              </div>
              <span className="font-mono text-xs text-[var(--accent)] tabular-nums">
                +100K / day
              </span>
            </div>

            <h2 className="mt-3 font-display text-lg font-medium text-[var(--fg)]">
              Daily playground bonus
            </h2>
            <p className="mt-1.5 text-xs sm:text-sm leading-relaxed text-[var(--fg-muted)]">
              Claim an extra{' '}
              <span className="font-medium text-[var(--fg)]">100,000 free tokens</span> once every 24 hours for quick API testing.
            </p>
          </div>

          <div className="mt-6 pt-4 border-t border-[var(--border-subtle)] flex items-center justify-between gap-3">
            <span className="text-xs text-[var(--fg-subtle)]">
              {dailyClaimed ? 'Already credited today' : 'Ready to claim'}
            </span>
            <button
              type="button"
              disabled={dailyClaimed || busyAction === 'daily'}
              onClick={handleClaimDaily}
              className={`btn btn-sm ${dailyClaimed ? '' : 'btn-primary'}`}
            >
              {dailyClaimed ? (
                <>
                  <Check className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" /> Claimed today
                </>
              ) : (
                <>
                  <Zap className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" /> Claim +100K tokens
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
