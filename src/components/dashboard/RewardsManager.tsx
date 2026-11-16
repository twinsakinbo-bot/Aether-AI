'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Gift,
  Send,
  Copy,
  Check,
  Sparkles,
  ArrowUpRight,
  ShieldCheck,
  Users,
  Coins,
  CheckCircle2,
  AlertCircle,
  Zap,
  CalendarCheck,
  Award,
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

    fetch('/api/wallet', {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    })
      .then((res) => res.json())
      .then(async (payload) => {
        if (cancelled) return;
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
                  'Referral code redeemed automatically! +5,000,000 bonus tokens added to your balance.'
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
    const interval = setInterval(async () => {
      try {
        const res = await fetch('/api/wallet', {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        const payload = await res.json();
        if (payload?.data?.telegramVerified) {
          setState(payload.data);
          setSuccess(
            'Telegram verified via @Aether_AI_Gateway_Bot! +50,000,000 bonus tokens unlocked on your account.'
          );
        }
      } catch {
        // Transient poll error
      }
    }, 5000);
    return () => clearInterval(interval);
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
      setSuccess('Telegram verified! +50,000,000 bonus tokens unlocked on your account.');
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
      setSuccess('Referral code redeemed! +5,000,000 bonus tokens added to your balance.');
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
      if (payload?.data?.alreadyClaimed) {
        setDailyClaimed(true);
      } else {
        setSuccess(
          `Daily developer bonus claimed! ${(tokens ?? 0).toLocaleString()} tokens added to your balance.`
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
    <div className="space-y-8 pb-16">
      {/* Hero Header */}
      <div className="relative overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface-raised)] p-6 sm:p-8">
        <div
          aria-hidden
          className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full opacity-20 blur-3xl"
          style={{ background: 'var(--accent)' }}
        />
        <div className="relative flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-1 text-xs font-medium text-[var(--accent)]">
              <Gift className="h-3.5 w-3.5" />
              Community &amp; Developer Rewards Program
            </div>
            <h1 className="mt-3 text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--fg)]">
              Free Developer Rewards
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--fg-muted)]">
              Earn free token grants by connecting your Telegram handle, inviting other builders, and
              completing daily platform milestones. All reward tokens credit immediately with zero expiration.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--accent-soft)] px-5 py-3.5">
              <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--accent)]">
                Reserve &amp; Bonus Pool
              </div>
              <div className="mt-0.5 text-2xl font-bold tabular-nums text-[var(--fg)]">
                {loading ? '...' : `${formatTokens(state?.bonusTokens ?? 0)}`}
                <span className="text-xs font-normal ml-1 text-[var(--fg-muted)]">tokens</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Status Messages */}
      {error && (
        <div className="flex items-center gap-3 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger)]/10 px-4 py-3 text-sm text-[var(--danger)]">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="flex items-center gap-3 rounded-xl border border-[var(--success)]/40 bg-[var(--success)]/10 px-4 py-3 text-sm text-[var(--success)]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {/* Primary Rewards Grid: Telegram Verification & Referrals */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* 1. Telegram Verification Bonus */}
        <div className="flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-7 shadow-sm">
          <div>
            <div className="flex items-center justify-between">
              <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                <Send className="h-5 w-5" />
              </div>
              <span className="rounded-full bg-[var(--accent-soft)] px-3 py-1 text-xs font-semibold text-[var(--accent)]">
                +50,000,000 Tokens
              </span>
            </div>

            <h2 className="mt-5 text-xl font-semibold text-[var(--fg)]">
              Telegram Verification Bonus
            </h2>
            <p className="mt-1.5 text-xs sm:text-sm leading-relaxed text-[var(--fg-muted)]">
              Verify your Telegram identity via our automated bot and join our official developer announcements.
              Unlocks a one-time grant of <strong className="text-[var(--fg)]">50M bonus tokens</strong>.
            </p>

            {state?.telegramVerified ? (
              <div className="mt-6 rounded-xl border border-[var(--success)]/30 bg-[var(--success)]/10 p-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-[var(--success)]">
                  <ShieldCheck className="h-5 w-5" />
                  Telegram Account Verified ({state.telegramUsername || '@verified'})
                </div>
                <p className="mt-1 text-xs text-[var(--fg-muted)]">
                  50,000,000 tokens are active in your reserve pool and automatically cover token failovers.
                </p>
                {state.telegramVerifiedAt && (
                  <p className="mt-2 text-[11px] font-mono text-[var(--fg-subtle)]">
                    Verified on {new Date(state.telegramVerifiedAt).toLocaleDateString()}
                  </p>
                )}
              </div>
            ) : (
              <form onSubmit={handleVerifyTelegram} className="mt-6 space-y-4">
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] p-4 text-xs space-y-3">
                  <div className="flex items-center justify-between text-[var(--fg-muted)]">
                    <span className="font-medium">1. Official Channel:</span>
                    <a
                      href="https://t.me/AetherGateway"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-[var(--accent)] hover:underline"
                    >
                      Join @AetherGateway <ArrowUpRight className="h-3.5 w-3.5" />
                    </a>
                  </div>
                  <div className="flex items-center justify-between text-[var(--fg-muted)]">
                    <span className="font-medium">2. Gateway Bot:</span>
                    <a
                      href={`https://t.me/Aether_AI_Gateway_Bot?start=${encodeURIComponent(state?.telegramVerificationCode || 'TG-AETHER')}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-[var(--accent)] hover:underline"
                    >
                      Open @Aether_AI_Gateway_Bot <ArrowUpRight className="h-3.5 w-3.5" />
                    </a>
                  </div>
                  <div>
                    <span className="text-[11px] uppercase tracking-wider text-[var(--fg-subtle)] block mb-1">
                      Your Unique Verification Code
                    </span>
                    <div className="flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 font-mono text-xs text-[var(--fg)]">
                      <span className="font-bold">{state?.telegramVerificationCode || 'TG-AETHER'}</span>
                      <button
                        type="button"
                        onClick={() =>
                          copyText('tg-code', state?.telegramVerificationCode || 'TG-AETHER')
                        }
                        className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:opacity-80"
                      >
                        {copiedKey === 'tg-code' ? (
                          <>
                            <Check className="h-3.5 w-3.5" /> Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" /> Copy Code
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
                      className="block text-[11px] font-medium uppercase tracking-wider text-[var(--fg-subtle)] mb-1"
                    >
                      Telegram Handle
                    </label>
                    <input
                      id="rewards-tg-handle"
                      type="text"
                      required
                      placeholder="@yourusername"
                      value={telegramHandle}
                      onChange={(e) => setTelegramHandle(e.target.value)}
                      className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-2 text-xs text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="rewards-tg-code"
                      className="block text-[11px] font-medium uppercase tracking-wider text-[var(--fg-subtle)] mb-1"
                    >
                      Verification Code
                    </label>
                    <input
                      id="rewards-tg-code"
                      type="text"
                      required
                      placeholder="TG-XXXXXX"
                      value={verificationCode}
                      onChange={(e) => setVerificationCode(e.target.value)}
                      className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-2 font-mono text-xs text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busyAction === 'telegram'}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-contrast)] transition-opacity hover:opacity-95 disabled:opacity-50"
                >
                  <ShieldCheck className="h-4 w-4" />
                  {busyAction === 'telegram' ? 'Verifying...' : 'Verify & Claim 50M Tokens'}
                </button>
              </form>
            )}
          </div>

          <div className="mt-6 border-t border-[var(--border-subtle)] pt-3 text-[11px] text-[var(--fg-subtle)]">
            Instant automatic sync: Messages sent to @Aether_AI_Gateway_Bot are validated in real time.
          </div>
        </div>

        {/* 2. Developer Referral Program */}
        <div className="flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-7 shadow-sm">
          <div>
            <div className="flex items-center justify-between">
              <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                <Users className="h-5 w-5" />
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-1 text-xs font-semibold text-[var(--fg)]">
                <Award className="h-3.5 w-3.5 text-[var(--accent)]" />
                {state?.referralCount ?? 0} referred
              </span>
            </div>

            <h2 className="mt-5 text-xl font-semibold text-[var(--fg)]">Developer Referral Program</h2>
            <p className="mt-1.5 text-xs sm:text-sm leading-relaxed text-[var(--fg-muted)]">
              Invite other engineers to build on Aether. They get{' '}
              <strong className="text-[var(--fg)]">5,000,000 bonus tokens</strong> upon signing up,
              and you receive <strong className="text-[var(--fg)]">5,000,000 tokens</strong> per developer.
            </p>

            <div className="mt-6 space-y-4">
              <div>
                <span className="text-[11px] font-medium uppercase tracking-wider text-[var(--fg-subtle)] block mb-1">
                  Your Personal Referral Code
                </span>
                <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] px-3.5 py-2.5">
                  <span className="font-mono text-sm font-semibold text-[var(--fg)]">
                    {state?.referralCode || 'AETHER-......'}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText('ref-code', state?.referralCode || '')}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)] hover:opacity-80"
                  >
                    {copiedKey === 'ref-code' ? (
                      <>
                        <Check className="h-3.5 w-3.5" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" /> Copy Code
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div>
                <span className="text-[11px] font-medium uppercase tracking-wider text-[var(--fg-subtle)] block mb-1">
                  Shareable Invite Link
                </span>
                <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] px-3.5 py-2.5">
                  <span className="truncate font-mono text-xs text-[var(--fg-muted)]">
                    {referralUrl}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText('ref-link', referralUrl)}
                    className="shrink-0 text-xs font-semibold text-[var(--accent)] hover:opacity-80"
                  >
                    {copiedKey === 'ref-link' ? 'Copied' : 'Copy Link'}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-6 border-t border-[var(--border)] pt-4">
            {state?.hasRedeemedReferral ? (
              <div className="flex items-center gap-2 text-xs font-medium text-[var(--success)]">
                <CheckCircle2 className="h-4 w-4" />
                Referral welcome bonus claimed (+5,000,000 tokens)
              </div>
            ) : (
              <form onSubmit={handleRedeemReferral} className="space-y-2">
                <label
                  htmlFor="rewards-ref-input"
                  className="block text-[11px] font-medium uppercase tracking-wider text-[var(--fg-subtle)]"
                >
                  Redeem a Friend&apos;s Referral Code
                </label>
                <div className="flex gap-2">
                  <input
                    id="rewards-ref-input"
                    type="text"
                    placeholder="AETHER-XXXXXX"
                    value={referralInput}
                    onChange={(e) => setReferralInput(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] px-3.5 py-2 font-mono text-xs uppercase text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:border-[var(--accent)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={busyAction === 'referral' || !referralInput.trim()}
                    className="shrink-0 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-raised)] px-4 py-2 text-xs font-semibold text-[var(--fg)] transition-colors hover:bg-[var(--accent-soft)] disabled:opacity-50"
                  >
                    {busyAction === 'referral' ? '...' : 'Claim 5M'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>

        {/* 3. Quest Reward Code Redemption */}
        <div className="flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-7 shadow-sm">
          <div>
            <div className="flex items-center justify-between">
              <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                <Ticket className="h-5 w-5" />
              </div>
              <span className="rounded-full bg-[var(--accent-soft)] px-3 py-1 text-xs font-semibold text-[var(--accent)]">
                Quest Rewards
              </span>
            </div>

            <h2 className="mt-5 text-xl font-semibold text-[var(--fg)]">Redeem a Reward Code</h2>
            <p className="mt-1.5 text-xs sm:text-sm leading-relaxed text-[var(--fg-muted)]">
              Finish a quest in Telegram and the bot sends you a code that starts with{' '}
              <span className="font-mono text-[var(--fg)]">AETHR-</span>. Paste it here to add the
              tokens to this account. Each code works once.
            </p>

            <form onSubmit={handleRedeemQuestCode} className="mt-6 space-y-3">
              <div className="flex flex-col gap-3 sm:flex-row">
                <input
                  type="text"
                  value={redeemInput}
                  onChange={(e) => setRedeemInput(e.target.value.toUpperCase())}
                  placeholder="AETHR-XXXXXX"
                  aria-label="Quest reward code"
                  spellCheck={false}
                  autoComplete="off"
                  className="min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] px-3.5 py-2.5 font-mono text-sm text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:border-[var(--accent)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                />
                <button
                  type="submit"
                  disabled={redeeming || !redeemInput.trim()}
                  className="shrink-0 rounded-xl px-4 py-2.5 text-xs font-semibold transition-all bg-[var(--accent)] text-[var(--accent-contrast)] hover:opacity-90 disabled:bg-[var(--surface-raised)] disabled:text-[var(--fg-subtle)] disabled:border disabled:border-[var(--border)] disabled:cursor-not-allowed"
                >
                  {redeeming ? 'Redeeming...' : 'Redeem Code'}
                </button>
              </div>
              <p className="text-xs text-[var(--fg-subtle)]">
                Codes from the Telegram bot work here too. Redeeming one on the site does not
                invalidate it in chat until it is used.
              </p>
            </form>
          </div>
        </div>

        {/* 4. Daily Claim & Playground Milestones */}
        <div className="flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-7 shadow-sm">
          <div>
            <div className="flex items-center justify-between">
              <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                <CalendarCheck className="h-5 w-5" />
              </div>
              <span className="rounded-full bg-[var(--accent-soft)] px-3 py-1 text-xs font-semibold text-[var(--accent)]">
                +100,000 / day
              </span>
            </div>

            <h2 className="mt-5 text-xl font-semibold text-[var(--fg)]">
              Daily Playground &amp; Build Bonus
            </h2>
            <p className="mt-1.5 text-xs sm:text-sm leading-relaxed text-[var(--fg-muted)]">
              Log into Aether once every 24 hours to claim an extra{' '}
              <strong className="text-[var(--fg)]">100,000 free tokens</strong> for rapid API
              experimentation in Playground or CI.
            </p>
          </div>

          <div className="mt-6 pt-4 border-t border-[var(--border-subtle)] flex items-center justify-between gap-3">
            <span className="text-xs text-[var(--fg-subtle)]">
              {dailyClaimed ? 'Already credited for today' : 'Ready to claim now'}
            </span>
            <button
              type="button"
              disabled={dailyClaimed || busyAction === 'daily'}
              onClick={handleClaimDaily}
              className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition-all ${
                dailyClaimed
                  ? 'border border-[var(--border)] bg-[var(--surface-raised)] text-[var(--fg-subtle)] cursor-default'
                  : 'bg-[var(--accent)] text-[var(--accent-contrast)] hover:opacity-90 shadow-sm'
              }`}
            >
              {dailyClaimed ? (
                <>
                  <Check className="h-3.5 w-3.5" /> Claimed Today
                </>
              ) : (
                <>
                  <Zap className="h-3.5 w-3.5" /> Claim +100K Tokens
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
