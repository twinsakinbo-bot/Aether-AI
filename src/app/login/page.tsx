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
  signInWithGitHub,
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

    const refCode = searchParams.get('ref');
    if (refCode && typeof window !== 'undefined') {
      localStorage.setItem('aether.pending_referral', refCode.trim().toUpperCase());
    }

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
      await signInWithGoogle(nextPath);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Google sign in failed.';
      if (/provider is not enabled|Unsupported provider/i.test(message)) {
        setErrorMessage(
          'Google sign-in is not enabled yet in Supabase Auth -> Providers -> Google. Enable it there or sign in with email below.'
        );
      } else {
        setErrorMessage(message);
      }
      setLoading(false);
    }
  };

  const handleGitHub = async () => {
    setErrorMessage(null);
    setSuccessMessage(null);
    if (!isSupabaseConfigured) {
      persistAndRedirect({
        name: 'GitHub User',
        email: 'user@github.com',
        isGuest: false,
      });
      return;
    }
    try {
      setLoading(true);
      await signInWithGitHub(nextPath);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'GitHub sign in failed.';
      // The GitHub provider is switched off on some projects. Saying so is
      // more useful than a bare failure, and the email form below still works.
      if (/provider is not enabled|Unsupported provider/i.test(message)) {
        setErrorMessage(
          'GitHub sign-in is not enabled for this site. Use an email address instead.'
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
      ? 'A free account comes with ten million tokens to start and a million a day, with no card.'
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
                background: 'var(--danger-subtle)',
                borderColor: 'color-mix(in srgb, var(--danger) 30%, transparent)',
                color: 'var(--danger)',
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
                background: 'var(--success-subtle)',
                borderColor: 'color-mix(in srgb, var(--success) 30%, transparent)',
                color: 'var(--success)',
              }}
            >
              <Check className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{successMessage}</span>
            </div>
          )}

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={handleGoogle}
              disabled={loading}
              className="btn w-full"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.13-1.57.38-2.29V6.62H1.29a11.99 11.99 0 0 0 0 10.76l3.98-3.09Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96Z"
                />
              </svg>
              Continue with Google
            </button>

            <button
              type="button"
              onClick={handleGitHub}
              disabled={loading}
              className="btn btn-github w-full"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.1.79-.25.79-.56v-2c-3.2.7-3.87-1.37-3.87-1.37-.52-1.33-1.28-1.69-1.28-1.69-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.03 1.76 2.69 1.25 3.35.96.1-.74.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.29 1.18-3.1-.12-.29-.51-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.18 1.84 1.18 3.1 0 4.42-2.69 5.39-5.26 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
              </svg>
              Continue with GitHub
            </button>
          </div>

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
              className="btn btn-primary w-full"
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
                kept. Free accounts get ten million tokens to start.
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
