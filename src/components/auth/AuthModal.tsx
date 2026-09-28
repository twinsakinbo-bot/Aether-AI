'use client';

import React, { useState, useEffect } from 'react';
import {
  X,
  User,
  Lock,
  Mail,
  Check,
  Settings2,
  LogOut,
  AlertCircle,
  Eye,
  EyeOff,
  Send,
} from 'lucide-react';
import { getUserProfile, saveUserProfile, UserProfile } from '@/lib/auth/user-context';
import {
  isSupabaseConfigured,
  signInWithGoogle,
  signInWithEmail,
  signUpWithEmail,
  signInWithMagicLink,
  signOut,
} from '@/lib/supabase/client';
import { Tooltip } from '../ui/Tooltip';
import { Logo } from '../ui/Logo';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onProfileUpdated?: (profile: UserProfile) => void;
}

export function AuthModal({ isOpen, onClose, onProfileUpdated }: AuthModalProps) {
  const [activeTab, setActiveTab] = useState<'auth' | 'memory'>('auth');
  const [authMode, setAuthMode] = useState<'signin' | 'signup' | 'magic'>('signin');

  // Form states
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Profile memory states
  const [name, setName] = useState('T.boy');
  const [role, setRole] = useState('Developer');
  const [instructions, setInstructions] = useState('');
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);

  // Status states
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      const prof = getUserProfile();
      setCurrentUser(prof);
      setName(prof.name || 'T.boy');
      setRole(prof.role || '');
      setInstructions(prof.customInstructions || '');
      setEmail(prof.email || '');
      setErrorMessage(null);
      setSuccessMessage(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleGoogleSignIn = async () => {
    try {
      setLoading(true);
      setErrorMessage(null);

      if (!isSupabaseConfigured) {
        // Fallback for demo when Supabase keys are not set yet
        const updated: UserProfile = {
          name: 'Google User',
          email: 'user@gmail.com',
          role: role || 'Developer',
          customInstructions: instructions,
          isGuest: false,
        };
        saveUserProfile(updated);
        setCurrentUser(updated);
        if (onProfileUpdated) onProfileUpdated(updated);
        setSuccessMessage('Signed in via Google (Demo Mode: set Supabase keys in .env for live OAuth)');
        setTimeout(() => onClose(), 1200);
        return;
      }

      await signInWithGoogle();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Google sign in failed.';
      setErrorMessage(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      if (!email.trim()) {
        throw new Error('Please enter a valid email address.');
      }

      if (!isSupabaseConfigured) {
        // Demo fallback
        const updated: UserProfile = {
          name: fullName.trim() || email.split('@')[0] || 'Aether User',
          email: email.trim(),
          role: role || 'Developer',
          customInstructions: instructions,
          isGuest: false,
        };
        saveUserProfile(updated);
        setCurrentUser(updated);
        if (onProfileUpdated) onProfileUpdated(updated);
        setSuccessMessage('Signed in successfully (Demo mode).');
        setTimeout(() => onClose(), 1000);
        return;
      }

      if (authMode === 'magic') {
        await signInWithMagicLink(email.trim());
        setSuccessMessage('Magic login link sent! Please check your email inbox.');
        return;
      }

      if (authMode === 'signin') {
        if (!password) throw new Error('Please enter your password.');
        const { user } = await signInWithEmail(email.trim(), password);
        const updated: UserProfile = {
          id: user?.id,
          name: user?.user_metadata?.full_name || email.split('@')[0] || 'Aether User',
          email: user?.email,
          role: role || 'Developer',
          customInstructions: instructions,
          isGuest: false,
        };
        saveUserProfile(updated);
        setCurrentUser(updated);
        if (onProfileUpdated) onProfileUpdated(updated);
        setSuccessMessage('Signed in successfully!');
        setTimeout(() => onClose(), 800);
      } else {
        // Sign Up
        if (!password || password.length < 6) {
          throw new Error('Password must be at least 6 characters.');
        }
        const { user } = await signUpWithEmail(email.trim(), password, fullName.trim());
        const updated: UserProfile = {
          id: user?.id,
          name: fullName.trim() || email.split('@')[0] || 'Aether User',
          email: user?.email,
          role: role || 'Developer',
          customInstructions: instructions,
          isGuest: false,
        };
        saveUserProfile(updated);
        setCurrentUser(updated);
        if (onProfileUpdated) onProfileUpdated(updated);
        setSuccessMessage('Account created successfully! Check email to verify.');
        setTimeout(() => onClose(), 1200);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Authentication failed.';
      setErrorMessage(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleSignOut = async () => {
    try {
      setLoading(true);
      if (isSupabaseConfigured) {
        await signOut();
      }
      const guestProfile: UserProfile = {
        name: 'Guest',
        role: 'Explorer',
        customInstructions: instructions,
        isGuest: true,
      };
      saveUserProfile(guestProfile);
      setCurrentUser(guestProfile);
      if (onProfileUpdated) onProfileUpdated(guestProfile);
      setSuccessMessage('Signed out successfully.');
      setTimeout(() => onClose(), 800);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error signing out.';
      setErrorMessage(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveMemory = (e: React.FormEvent) => {
    e.preventDefault();
    const updated: UserProfile = {
      ...(currentUser || { isGuest: true }),
      name: name.trim() || 'T.boy',
      role: role.trim() || undefined,
      customInstructions: instructions.trim() || undefined,
    };

    saveUserProfile(updated);
    setCurrentUser(updated);
    if (onProfileUpdated) onProfileUpdated(updated);

    setSuccessMessage('AI personalization preferences saved!');
    setTimeout(() => {
      setSuccessMessage(null);
      onClose();
    }, 900);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative w-full max-w-md rounded-2xl bg-white dark:bg-[#18181b] border border-slate-200 dark:border-white/10 shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-white/10 bg-slate-50/50 dark:bg-white/[0.02]">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-[#111111] dark:bg-[#ededed] text-white dark:text-[#0a0a0a] flex items-center justify-center">
              <Logo size="sm" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white leading-none">
                Aether Account
              </h2>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Powered by Supabase Auth
              </span>
            </div>
          </div>
          <Tooltip content="Close modal" side="left">
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </Tooltip>
        </div>

        {/* Navigation Tabs */}
        <div className="flex px-6 pt-4 gap-2 text-xs font-medium">
          <button
            onClick={() => {
              setActiveTab('auth');
              setErrorMessage(null);
              setSuccessMessage(null);
            }}
            className={`flex-1 py-2 rounded-xl text-center transition-all ${
              activeTab === 'auth'
                ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5'
            }`}
          >
            Authentication
          </button>
          <button
            onClick={() => {
              setActiveTab('memory');
              setErrorMessage(null);
              setSuccessMessage(null);
            }}
            className={`flex-1 py-2 rounded-xl text-center transition-all ${
              activeTab === 'memory'
                ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5'
            }`}
          >
            AI Memory & Profile
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6">
          {/* Status Messages */}
          {errorMessage && (
            <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-500 text-xs flex items-start gap-2 animate-in fade-in">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {successMessage && (
            <div className="mb-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-500 text-xs flex items-start gap-2 animate-in fade-in">
              <Check className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{successMessage}</span>
            </div>
          )}

          {activeTab === 'auth' ? (
            <div>
              {/* If user is already logged in as non-guest */}
              {currentUser && !currentUser.isGuest ? (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 flex items-center gap-3">
                    <div className="w-11 h-11 rounded-full bg-[#111111] dark:bg-[#ededed] text-white dark:text-[#0a0a0a] flex items-center justify-center font-bold text-sm">
                      {(currentUser.name || 'U').slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {currentUser.name}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                          Active
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {currentUser.email || 'Supabase User'}
                      </p>
                    </div>
                  </div>

                  <button
                    onClick={handleSignOut}
                    disabled={loading}
                    className="w-full py-2.5 rounded-xl border border-rose-200 dark:border-rose-900/40 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/20 font-medium text-xs flex items-center justify-center gap-2 transition-colors"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Sign Out</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Google OAuth Button */}
                  <button
                    type="button"
                    onClick={handleGoogleSignIn}
                    disabled={loading}
                    className="w-full flex items-center justify-center gap-3 py-2.5 px-4 rounded-xl bg-white dark:bg-[#212121] border border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-[#2a2a2a] text-slate-800 dark:text-white text-xs font-semibold shadow-sm transition-all"
                  >
                    {/* Official Multi-Color Google G Logo */}
                    <svg className="w-4 h-4" viewBox="0 0 24 24">
                      <path
                        fill="#4285F4"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                      />
                    </svg>
                    <span>Continue with Google</span>
                  </button>

                  {/* Divider */}
                  <div className="relative flex items-center justify-center my-3">
                    <div className="border-t border-slate-200 dark:border-white/10 w-full" />
                    <span className="bg-white dark:bg-[#18181b] px-3 text-[11px] font-medium text-slate-400 uppercase tracking-wider">
                      OR
                    </span>
                    <div className="border-t border-slate-200 dark:border-white/10 w-full" />
                  </div>

                  {/* Email Tab Mode Toggle */}
                  <div className="flex gap-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    <button
                      type="button"
                      onClick={() => setAuthMode('signin')}
                      className={`pb-1 border-b-2 transition-all ${
                        authMode === 'signin'
                          ? 'border-slate-900 dark:border-white text-slate-900 dark:text-white font-semibold'
                          : 'border-transparent hover:text-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => setAuthMode('signup')}
                      className={`pb-1 border-b-2 transition-all ${
                        authMode === 'signup'
                          ? 'border-slate-900 dark:border-white text-slate-900 dark:text-white font-semibold'
                          : 'border-transparent hover:text-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      Sign Up
                    </button>
                    <button
                      type="button"
                      onClick={() => setAuthMode('magic')}
                      className={`pb-1 border-b-2 transition-all ${
                        authMode === 'magic'
                          ? 'border-slate-900 dark:border-white text-slate-900 dark:text-white font-semibold'
                          : 'border-transparent hover:text-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      Magic Link
                    </button>
                  </div>

                  {/* Email & Password Form */}
                  <form onSubmit={handleEmailAuth} className="space-y-3 text-xs">
                    {authMode === 'signup' && (
                      <div>
                        <label className="block text-slate-600 dark:text-slate-400 mb-1 font-medium">
                          Full Name
                        </label>
                        <div className="relative">
                          <User className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
                          <input
                            type="text"
                            value={fullName}
                            onChange={(e) => setFullName(e.target.value)}
                            placeholder="Your Name"
                            className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl pl-9 pr-3 py-2 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-slate-900 dark:focus:border-white"
                          />
                        </div>
                      </div>
                    )}

                    <div>
                      <label className="block text-slate-600 dark:text-slate-400 mb-1 font-medium">
                        Email Address
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
                        <input
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="name@example.com"
                          className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl pl-9 pr-3 py-2 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-slate-900 dark:focus:border-white"
                        />
                      </div>
                    </div>

                    {authMode !== 'magic' && (
                      <div>
                        <label className="block text-slate-600 dark:text-slate-400 mb-1 font-medium">
                          Password
                        </label>
                        <div className="relative">
                          <Lock className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
                          <input
                            type={showPassword ? 'text' : 'password'}
                            required
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="••••••••"
                            className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl pl-9 pr-10 py-2 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-slate-900 dark:focus:border-white"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword(!showPassword)}
                            className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                          >
                            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full py-2.5 rounded-xl bg-[#111111] dark:bg-[#ededed] text-white dark:text-[#0a0a0a] font-semibold flex items-center justify-center gap-2 transition-all mt-2"
                    >
                      {loading ? (
                        <span>Processing...</span>
                      ) : authMode === 'magic' ? (
                        <>
                          <Send className="w-3.5 h-3.5" />
                          <span>Send Magic Link</span>
                        </>
                      ) : authMode === 'signup' ? (
                        <span>Create Account</span>
                      ) : (
                        <span>Sign In</span>
                      )}
                    </button>
                  </form>

                  {!isSupabaseConfigured && (
                    <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 text-[11px] leading-relaxed">
                      💡 <strong>Supabase Note:</strong> Add <code>NEXT_PUBLIC_SUPABASE_URL</code> and{' '}
                      <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> to your <code>.env</code> file for live cloud auth. Demo mode is active.
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            /* AI Personalization & Memory Tab */
            <form onSubmit={handleSaveMemory} className="space-y-3.5 text-xs">
              <div>
                <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">
                  Your Display Name
                </label>
                <div className="relative">
                  <User className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. T.boy"
                    className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl pl-9 pr-3 py-2 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-slate-900 dark:focus:border-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">
                  Profession / Role
                </label>
                <div className="relative">
                  <Settings2 className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
                  <input
                    type="text"
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    placeholder="e.g. Software Engineer, Researcher"
                    className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl pl-9 pr-3 py-2 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-slate-900 dark:focus:border-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">
                  Custom AI Instructions & Memory
                </label>
                <textarea
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  placeholder="What would you like Aether to know about you to provide tailored answers?"
                  rows={3}
                  className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl p-3 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-slate-900 dark:focus:border-white resize-none leading-relaxed"
                />
              </div>

              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-semibold flex items-center justify-center gap-2 hover:opacity-90 transition-all shadow-md mt-2"
              >
                <Check className="w-4 h-4" />
                <span>Save Memory Settings</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
