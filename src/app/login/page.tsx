'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { Mail, Lock, User, Eye, EyeOff, ArrowLeft, AlertCircle, Check, Loader2 } from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import {
  isSupabaseConfigured,
  signInWithGoogle,
  signInWithEmail,
  signUpWithEmail,
  signInWithMagicLink,
} from '@/lib/supabase/client';
import { saveUserProfile, UserProfile } from '@/lib/auth/user-context';

type Mode = 'signin' | 'signup' | 'magic';

export default function LoginPage() {
  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const m = params.get('mode');
    if (m === 'signup' || m === 'magic' || m === 'signin') setMode(m);
  }, []);

  const persistAndRedirect = (prof: UserProfile) => {
    saveUserProfile(prof);
    if (typeof window !== 'undefined') {
      window.location.href = '/chat';
    }
  };

  const handleGoogle = async () => {
    setErrorMessage(null);
    setSuccessMessage(null);
    if (!isSupabaseConfigured) {
      persistAndRedirect({
        name: 'Google User',
        email: 'user@gmail.com',
        role: 'Developer',
        isGuest: false,
      });
      return;
    }
    try {
      setLoading(true);
      await signInWithGoogle();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Google sign in failed.');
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
        persistAndRedirect({ name, email: email.trim(), role: 'Developer', isGuest: false });
        return;
      }

      if (mode === 'magic') {
        await signInWithMagicLink(email.trim());
        setSuccessMessage('Magic link sent — check your inbox.');
        return;
      }

      if (mode === 'signup') {
        if (password.length < 6) throw new Error('Password must be at least 6 characters.');
        const { user } = await signUpWithEmail(email.trim(), password, fullName.trim());
        const prof: UserProfile = {
          id: user?.id,
          name: fullName.trim() || email.split('@')[0] || 'Aether User',
          email: user?.email,
          role: 'Developer',
          isGuest: false,
        };
        saveUserProfile(prof);
        setSuccessMessage('Account created — check your email to verify, then sign in.');
      } else {
        const { user } = await signInWithEmail(email.trim(), password);
        persistAndRedirect({
          id: user?.id,
          name: user?.user_metadata?.full_name || email.split('@')[0] || 'Aether User',
          email: user?.email,
          role: 'Developer',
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
    mode === 'signup' ? 'Create your account' : mode === 'magic' ? 'Sign in with a magic link' : 'Welcome back';

  return (
    <div className="min-h-screen bg-[#fafafa] dark:bg-[#0a0a0a] text-slate-900 dark:text-[#ededed] flex flex-col">
      <header className="h-16 px-6 flex items-center">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm text-slate-500 dark:text-[#8a8a8a] hover:text-slate-900 dark:hover:text-[#ededed] transition-colors rounded-lg px-2 py-1.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-400"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Back to home
        </Link>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-10">
        <div className="w-full max-w-sm">
          <div className="flex flex-col items-center text-center mb-8">
            <Logo size="md" />
            <h1 className="text-xl font-medium tracking-tight mt-4">{heading}</h1>
            <p className="text-xs text-slate-500 dark:text-[#8a8a8a] mt-1.5">
              Sign in to Aether to save your chats and settings.
            </p>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          )}
          {successMessage && (
            <div
              role="status"
              className="mb-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs flex items-start gap-2"
            >
              <Check className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{successMessage}</span>
            </div>
          )}

          <button
            type="button"
            onClick={handleGoogle}
            disabled={loading}
            className="w-full flex items-center justify-center gap-3 py-2.5 px-4 rounded-xl bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.1] hover:bg-slate-50 dark:hover:bg-white/[0.04] text-sm font-medium transition-colors disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-400"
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
            <div className="border-t border-slate-200 dark:border-white/[0.08] w-full" />
            <span className="bg-[#fafafa] dark:bg-[#0a0a0a] px-3 text-[11px] font-medium text-slate-400 uppercase tracking-wider">
              or
            </span>
            <div className="border-t border-slate-200 dark:border-white/[0.08] w-full" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-3" noValidate>
            {mode === 'signup' && (
              <div>
                <label htmlFor="fullName" className="block text-xs font-medium text-slate-600 dark:text-[#b4b4b4] mb-1.5">
                  Full name
                </label>
                <div className="relative">
                  <User className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                  <input
                    id="fullName"
                    name="name"
                    type="text"
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Your name"
                    className="w-full bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.1] rounded-xl pl-9 pr-3 py-2 text-sm focus:outline-none focus:border-slate-400 dark:focus:border-white/25"
                  />
                </div>
              </div>
            )}

            <div>
              <label htmlFor="email" className="block text-xs font-medium text-slate-600 dark:text-[#b4b4b4] mb-1.5">
                Email address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                <input
                  id="email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.1] rounded-xl pl-9 pr-3 py-2 text-sm focus:outline-none focus:border-slate-400 dark:focus:border-white/25"
                />
              </div>
            </div>

            {mode !== 'magic' && (
              <div>
                <label htmlFor="password" className="block text-xs font-medium text-slate-600 dark:text-[#b4b4b4] mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.1] rounded-xl pl-9 pr-10 py-2 text-sm focus:outline-none focus:border-slate-400 dark:focus:border-white/25"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-[#ededed]"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-[#111111] dark:bg-[#ededed] text-white dark:text-[#0a0a0a] text-sm font-medium hover:opacity-90 transition-opacity disabled:opacity-60 flex items-center justify-center gap-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-400"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
              {mode === 'signup' ? 'Create account' : mode === 'magic' ? 'Send magic link' : 'Sign in'}
            </button>
          </form>

          <div className="flex items-center justify-center gap-4 mt-5 text-xs">
            {mode !== 'signin' && (
              <button onClick={() => setMode('signin')} className="text-slate-500 dark:text-[#8a8a8a] hover:text-slate-900 dark:hover:text-[#ededed] transition-colors">
                Sign in
              </button>
            )}
            {mode !== 'signup' && (
              <button onClick={() => setMode('signup')} className="text-slate-500 dark:text-[#8a8a8a] hover:text-slate-900 dark:hover:text-[#ededed] transition-colors">
                Create account
              </button>
            )}
            {mode !== 'magic' && (
              <button onClick={() => setMode('magic')} className="text-slate-500 dark:text-[#8a8a8a] hover:text-slate-900 dark:hover:text-[#ededed] transition-colors">
                Magic link
              </button>
            )}
          </div>

          <p className="text-center text-[11px] text-slate-400 dark:text-[#5a5a5a] mt-8 leading-relaxed">
            By continuing you agree to our{' '}
            <Link href="/legal/terms" className="underline hover:text-slate-600 dark:hover:text-[#8a8a8a]">Terms</Link>{' '}
            and{' '}
            <Link href="/legal/privacy" className="underline hover:text-slate-600 dark:hover:text-[#8a8a8a]">Privacy Policy</Link>.
          </p>
        </div>
      </main>
    </div>
  );
}