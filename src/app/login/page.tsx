'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { Mail, Lock, User, Eye, EyeOff, ArrowLeft, AlertCircle, Check, Loader2, KeyRound } from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import { ThemeToggle } from '@/components/theme/ThemeToggle';
import {
  isSupabaseConfigured,
  signInWithGoogle,
  signInWithEmail,
  signUpWithEmail,
  signInWithMagicLink,
  getSession,
} from '@/lib/supabase/client';
import { saveUserProfile, UserProfile } from '@/lib/auth/user-context';
import { BuildGuard } from '@/components/gateway/BuildGuard';

type Mode = 'signin' | 'signup' | 'magic';

/**
 * The sign-in page.
 *
 * A gateway account exists to hold API keys and usage, so the page says
 * that instead of talking about saved chats, and it lands the user in the
 * dashboard where the keys are.
 */

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  /** Where to go once the session exists. */
  const nextPath = searchParams.get('next') || '/dashboard';

  useEffect(() => {
    const m = searchParams.get('mode');
    if (m === 'signup' || m === 'magic' || m === 'signin') setMode(m);

    // A confirmed account comes back from the email link with a session
    // already in the URL hash. Send it on to where it was headed instead of
    // making the user sign in a second time.
    if (searchParams.get('confirmed') === '1') {
      getSession().then((session) => {
        if (session?.access_token) {
          window.location.assign(nextPath);
        } else {
          setMode('signin');
          setSuccessMessage('Your email is confirmed. Sign in to continue.');
        }
      });
    }
  }, [searchParams, nextPath, router]);

  const persistAndRedirect = (prof: UserProfile) => {
    saveUserProfile(prof);
    if (typeof window !== 'undefined') {
      // A full navigation, not a client-side one. The dashboard reads the
      // session from storage when it mounts, and a soft navigation can mount
      // it before the auth client has finished writing the new session.
      window.location.assign(nextPath);
    }
  };

  const handleGoogle = async () => {
    setErrorMessage(null);
    setSuccessMessage(null);
    if (!isSupabaseConfigured) {
      persistAndRedirect({
        name: 'Google User',
        email: 'user@gmail.com',
        isGuest: false,
      });
      return;
    }
    try {
      setLoading(true);
      await signInWithGoogle();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Google sign in failed.';
      // The Google provider is switched off on some projects. Saying so is
      // more useful than a bare failure, and the email form below still works.
      if (/provider is not enabled|Unsupported provider/i.test(message)) {
        setErrorMessage(
          'Google sign-in is not enabled for this site. Use an email address instead.'
        );
      } else {
        setErrorMessage(message);
      }
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!email.trim()) {
      setErrorMessage('Please enter your email address.');
      return;
    }

    setLoading(true);
    try {
      if (!isSupabaseConfigured) {
        const name = fullName.trim() || email.split('@')[0] || 'Aether User';
        persistAndRedirect({ name, email: email.trim(), isGuest: false });
        return;
      }

      if (mode === 'magic') {
        await signInWithMagicLink(email.trim());
        setSuccessMessage('Magic link sent. Check your inbox.');
        return;
      }

      if (mode === 'signup') {
        if (password.length < 6) throw new Error('Password must be at least 6 characters.');
        const { user } = await signUpWithEmail(email.trim(), password, fullName.trim());
        const prof: UserProfile = {
          id: user?.id,
          name: fullName.trim() || email.split('@')[0] || 'Aether User',
          email: user?.email,
          isGuest: false,
        };
        saveUserProfile(prof);
        setSuccessMessage(
          'Account created. We sent a confirmation link to that address. Open it, then sign in.'
        );
      } else {
        const { user } = await signInWithEmail(email.trim(), password);
        persistAndRedirect({
          id: user?.id,
          name: user?.user_metadata?.full_name || email.split('@')[0] || 'Aether User',
          email: user?.email,
          isGuest: false,
        });
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const heading =
    mode === 'signup'
      ? 'Create your account'
      : mode === 'magic'
        ? 'Sign in with a magic link'
        : 'Welcome back';

  const subheading =
    mode === 'signup'
      ? 'A free account comes with 1,000,000 tokens a month and no card.'
      : 'Sign in to manage your API keys and see your usage.';

  const inputClass =
    'w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl pl-9 pr-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)] transition-colors';

  const labelClass = 'block text-[11px] font-mono uppercase tracking-wider mb-1.5 text-[var(--text-muted)]';

  return (
    <div
      className="relative min-h-screen flex flex-col"
      style={{ background: 'var(--bg-main)', color: 'var(--text-primary)' }}
    >
      <div className="aether-glow absolute inset-0 overflow-hidden pointer-events-none" aria-hidden="true" />

      <BuildGuard />

      <header className="relative z-10 h-16 px-5 sm:px-8 flex items-center justify-between border-b border-[var(--border-color)] aether-glass">
        <Link href="/" className="flex items-center gap-2.5 rounded-lg">
          <Logo size="sm" />
          <span className="text-sm font-semibold tracking-tight">Aether</span>
          <span
            className="hidden sm:inline text-[10px] font-mono px-1.5 py-0.5 rounded border"
            style={{ color: 'var(--text-muted)', borderColor: 'var(--border-color)' }}
          >
            gateway
          </span>
        </Link>
        <div className="flex items-center gap-3">
          <Link
            href="/docs"
            className="hidden sm:inline text-sm transition-colors hover:opacity-70"
            style={{ color: 'var(--text-secondary)' }}
          >
            Docs
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <main className="relative z-10 flex-1 flex items-center justify-center px-5 sm:px-6 py-12">
        <div className="w-full max-w-sm">
          <div className="flex flex-col items-center text-center mb-8">
            <Logo size="md" />
            <h1 className="font-display text-xl font-semibold tracking-tight mt-5">{heading}</h1>
            <p className="text-[13px] mt-2 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              {subheading}
            </p>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="mb-4 p-3 rounded-xl border text-xs flex items-start gap-2"
              style={{
                background: 'rgba(225, 29, 72, 0.08)',
                borderColor: 'rgba(225, 29, 72, 0.22)',
                color: '#e11d48',
              }}
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          )}
          {successMessage && (
            <div
              role="status"
              className="mb-4 p-3 rounded-xl border text-xs flex items-start gap-2"
              style={{
                background: 'rgba(16, 185, 129, 0.08)',
                borderColor: 'rgba(16, 185, 129, 0.22)',
                color: '#059669',
              }}
            >
              <Check className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{successMessage}</span>
            </div>
          )}

          <button
            type="button"
            onClick={handleGoogle}
            disabled={loading}
            className="w-full flex items-center justify-center gap-3 py-2.5 px-4 rounded-xl text-sm font-medium transition-colors disabled:opacity-60"
            style={{
              background: 'var(--bg-surface)',
              border: '1px solid var(--border-color)',
              color: 'var(--text-primary)',
            }}
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
            </svg>
            Continue with Google
          </button>

          <div className="relative flex items-center justify-center my-5" aria-hidden="true">
            <div className="border-t border-[var(--border-color)] w-full" />
            <span
              className="px-3 text-[10px] font-mono uppercase tracking-wider"
              style={{ background: 'var(--bg-main)', color: 'var(--text-muted)' }}
            >
              or
            </span>
            <div className="border-t border-[var(--border-color)] w-full" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {mode === 'signup' && (
              <div>
                <label htmlFor="fullName" className={labelClass}>
                  Full name
                </label>
                <div className="relative">
                  <User
                    className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2"
                    style={{ color: 'var(--text-muted)' }}
                    aria-hidden="true"
                  />
                  <input
                    id="fullName"
                    name="name"
                    type="text"
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Your name"
                    className={inputClass}
                  />
                </div>
              </div>
            )}

            <div>
              <label htmlFor="email" className={labelClass}>
                Email address
              </label>
              <div className="relative">
                <Mail
                  className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2"
                  style={{ color: 'var(--text-muted)' }}
                  aria-hidden="true"
                />
                <input
                  id="email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className={inputClass}
                />
              </div>
            </div>

            {mode !== 'magic' && (
              <div>
                <label htmlFor="password" className={labelClass}>
                  Password
                </label>
                <div className="relative">
                  <Lock
                    className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2"
                    style={{ color: 'var(--text-muted)' }}
                    aria-hidden="true"
                  />
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className={`${inputClass} pr-10`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {mode === 'signup' && (
                  <p className="text-[11px] mt-1.5" style={{ color: 'var(--text-muted)' }}>
                    At least 6 characters.
                  </p>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl text-sm font-medium transition-opacity hover:opacity-90 disabled:opacity-60 flex items-center justify-center gap-2"
              style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
              {mode === 'signup' ? 'Create account' : mode === 'magic' ? 'Send magic link' : 'Sign in'}
            </button>
          </form>

          <div className="flex items-center justify-center gap-4 mt-6 text-xs">
            {mode !== 'signin' && (
              <button
                onClick={() => setMode('signin')}
                className="transition-colors"
                style={{ color: 'var(--text-secondary)' }}
              >
                Sign in
              </button>
            )}
            {mode !== 'signup' && (
              <button
                onClick={() => setMode('signup')}
                className="transition-colors"
                style={{ color: 'var(--text-secondary)' }}
              >
                Create account
              </button>
            )}
            {mode !== 'magic' && (
              <button
                onClick={() => setMode('magic')}
                className="transition-colors"
                style={{ color: 'var(--text-secondary)' }}
              >
                Magic link
              </button>
            )}
          </div>

          {mode === 'signup' && (
            <div
              className="mt-6 rounded-xl border p-3.5 flex items-start gap-2.5"
              style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
            >
              <KeyRound
                className="w-4 h-4 shrink-0 mt-0.5"
                style={{ color: 'var(--accent)' }}
                aria-hidden="true"
              />
              <p className="text-[12px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                Your key is shown once when you create it, and only a hash of it is
                kept. Free accounts get a million tokens a month.
              </p>
            </div>
          )}

          <p
            className="text-center text-[11px] mt-8 leading-relaxed"
            style={{ color: 'var(--text-muted)' }}
          >
            By continuing you agree to our{' '}
            <Link href="/legal/terms" className="underline" style={{ color: 'var(--text-secondary)' }}>
              Terms
            </Link>{' '}
            and{' '}
            <Link href="/legal/privacy" className="underline" style={{ color: 'var(--text-secondary)' }}>
              Privacy Policy
            </Link>
            .
          </p>

          <div className="mt-6 text-center">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs transition-colors"
              style={{ color: 'var(--text-muted)' }}
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Back to the site
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div
          className="min-h-screen flex items-center justify-center"
          style={{ background: 'var(--bg-main)', color: 'var(--text-muted)' }}
        >
          <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
