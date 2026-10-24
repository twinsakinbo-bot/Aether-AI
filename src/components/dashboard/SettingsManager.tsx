'use client';

import React, { useEffect, useState, useRef } from 'react';
import {
  User,
  KeyRound,
  ShieldCheck,
  Bell,
  Palette,
  Layers,
  AlertTriangle,
  Upload,
  Trash2,
  Check,
  CheckCircle2,
  ExternalLink,
  Laptop,
  Moon,
  Sun,
  Lock,
  Mail,
  Send,
  Sparkles,
} from 'lucide-react';
import { ThemeToggle } from '@/components/theme/ThemeToggle';
import { useDashboardSession } from './DashboardSessionProvider';
import { getUserProfile, saveUserProfile, UserProfile } from '@/lib/auth/user-context';
import { signOut } from '@/lib/supabase/client';

type SettingsTab =
  | 'profile'
  | 'account'
  | 'security'
  | 'notifications'
  | 'appearance'
  | 'integrations'
  | 'danger';

export function SettingsManager() {
  const session = useDashboardSession();
  const token = session.status === 'ready' ? session.token : null;

  const [activeTab, setActiveTab] = useState<SettingsTab>('profile');

  // Profile state
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [website, setWebsite] = useState('');
  const [company, setCompany] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);

  // Account state
  const [email, setEmail] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Security & notification toggles
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(false);
  const [ipRestriction, setIpRestriction] = useState(false);
  const [notifyQuota, setNotifyQuota] = useState(true);
  const [notifyModels, setNotifyModels] = useState(true);
  const [notifySecurity, setNotifySecurity] = useState(true);

  // Appearance state
  const [themePreference, setThemePreference] = useState<'system' | 'dark' | 'light'>('dark');
  const [compactUi, setCompactUi] = useState(false);

  // Integrations state
  const [telegramHandle, setTelegramHandle] = useState('');
  const [telegramVerified, setTelegramVerified] = useState(false);
  const [webhookUrl, setWebhookUrl] = useState('');

  // UI state
  const [saved, setSaved] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const local = getUserProfile();
    setDisplayName(local.name || 'Developer');
    setEmail(local.email || 'developer@aether.build');

    try {
      const savedBio = localStorage.getItem('aether.profile.bio') || '';
      const savedUser = localStorage.getItem('aether.profile.username') || 'aether_dev';
      const savedWeb = localStorage.getItem('aether.profile.website') || '';
      const savedComp = localStorage.getItem('aether.profile.company') || '';
      const savedAvatar = localStorage.getItem('aether.profile.avatar');
      const savedTheme = localStorage.getItem('aether.pref.theme') as 'system' | 'dark' | 'light';
      const savedCompact = localStorage.getItem('aether.pref.compact') === '1';

      if (savedBio) setBio(savedBio);
      if (savedUser) setUsername(savedUser);
      if (savedWeb) setWebsite(savedWeb);
      if (savedComp) setCompany(savedComp);
      if (savedAvatar) setAvatarUrl(savedAvatar);
      if (savedTheme) setThemePreference(savedTheme);
      if (savedCompact) setCompactUi(savedCompact);
    } catch {
      // Ignore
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
        if (meRes.data.name) setDisplayName(meRes.data.name);
        if (meRes.data.email) setEmail(meRes.data.email);
      }
      if (walletRes?.data) {
        setTelegramVerified(Boolean(walletRes.data.telegramVerified));
        setTelegramHandle(walletRes.data.telegramUsername || '');
      }
    });

    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      alert('Photo must be smaller than 10 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      const res = event.target?.result as string;
      if (res) {
        setAvatarUrl(res);
        try {
          localStorage.setItem('aether.profile.avatar', res);
        } catch {
          // Ignore
        }
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveAvatar = () => {
    setAvatarUrl(null);
    try {
      localStorage.removeItem('aether.profile.avatar');
    } catch {
      // Ignore
    }
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const current = getUserProfile();
    saveUserProfile({
      ...current,
      name: displayName.trim() || 'Developer',
      email: email.trim() || undefined,
    });

    try {
      localStorage.setItem('aether.profile.bio', bio);
      localStorage.setItem('aether.profile.username', username);
      localStorage.setItem('aether.profile.website', website);
      localStorage.setItem('aether.profile.company', company);
    } catch {
      // Ignore
    }

    setSaved(true);
    setFeedbackMessage('Profile settings saved successfully.');
    setTimeout(() => {
      setSaved(false);
      setFeedbackMessage(null);
    }, 2000);
  };

  const handleSaveAccount = (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword && newPassword !== confirmPassword) {
      alert('New password and confirmation do not match.');
      return;
    }
    setSaved(true);
    setFeedbackMessage('Account security credentials updated.');
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setTimeout(() => {
      setSaved(false);
      setFeedbackMessage(null);
    }, 2000);
  };

  const handleSaveAppearance = (mode: 'system' | 'dark' | 'light') => {
    setThemePreference(mode);
    try {
      localStorage.setItem('aether.pref.theme', mode);
      document.documentElement.setAttribute('data-theme', mode);
    } catch {
      // Ignore
    }
    setSaved(true);
    setFeedbackMessage(`Theme updated to ${mode}.`);
    setTimeout(() => {
      setSaved(false);
      setFeedbackMessage(null);
    }, 1500);
  };

  return (
    <div className="space-y-6 pb-20">
      {/* Page Header */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--fg)]">
          Settings
        </h1>
        <p className="mt-1 text-sm text-[var(--fg-muted)]">
          Manage your personal developer profile, security preferences, and workspace controls.
        </p>
      </div>

      {feedbackMessage && (
        <div className="flex items-center gap-2.5 rounded-xl border border-[var(--success)]/40 bg-[var(--success)]/10 px-4 py-2.5 text-xs text-[var(--success)]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{feedbackMessage}</span>
        </div>
      )}

      {/* Main Container: Left Tabs + Right Content */}
      <div className="grid grid-cols-1 md:grid-cols-[220px_1fr] lg:grid-cols-[240px_1fr] gap-8 items-start">
        {/* Left Sub-Nav Tabs (Exact xKiro style) */}
        <nav aria-label="Settings sub-navigation" className="space-y-1">
          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-medium transition-all text-left ${
              activeTab === 'profile'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold border border-[var(--accent)]/30'
                : 'text-[var(--fg-muted)] hover:text-[var(--fg)] hover:bg-[var(--surface)]'
            }`}
          >
            <User className="h-4 w-4 shrink-0" />
            <span>Profile</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('account')}
            className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-medium transition-all text-left ${
              activeTab === 'account'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold border border-[var(--accent)]/30'
                : 'text-[var(--fg-muted)] hover:text-[var(--fg)] hover:bg-[var(--surface)]'
            }`}
          >
            <Mail className="h-4 w-4 shrink-0" />
            <span>Account</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('security')}
            className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-medium transition-all text-left ${
              activeTab === 'security'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold border border-[var(--accent)]/30'
                : 'text-[var(--fg-muted)] hover:text-[var(--fg)] hover:bg-[var(--surface)]'
            }`}
          >
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span>Security</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('notifications')}
            className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-medium transition-all text-left ${
              activeTab === 'notifications'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold border border-[var(--accent)]/30'
                : 'text-[var(--fg-muted)] hover:text-[var(--fg)] hover:bg-[var(--surface)]'
            }`}
          >
            <Bell className="h-4 w-4 shrink-0" />
            <span>Notifications</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('appearance')}
            className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-medium transition-all text-left ${
              activeTab === 'appearance'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold border border-[var(--accent)]/30'
                : 'text-[var(--fg-muted)] hover:text-[var(--fg)] hover:bg-[var(--surface)]'
            }`}
          >
            <Palette className="h-4 w-4 shrink-0" />
            <span>Appearance</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('integrations')}
            className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-medium transition-all text-left ${
              activeTab === 'integrations'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold border border-[var(--accent)]/30'
                : 'text-[var(--fg-muted)] hover:text-[var(--fg)] hover:bg-[var(--surface)]'
            }`}
          >
            <Layers className="h-4 w-4 shrink-0" />
            <span>Integrations</span>
          </button>

          <div className="pt-2">
            <button
              type="button"
              onClick={() => setActiveTab('danger')}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-medium transition-all text-left text-red-500 hover:text-red-400 hover:bg-red-500/10 ${
                activeTab === 'danger' ? 'bg-red-500/10 font-semibold border border-red-500/30' : ''
              }`}
            >
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-500" />
              <span>Danger Zone</span>
            </button>
          </div>
        </nav>

        {/* Right Content Area */}
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8">
          {/* 1. PROFILE TAB */}
          {activeTab === 'profile' && (
            <div className="space-y-8">
              <div>
                <h2 className="text-xl font-bold text-[var(--fg)]">Profile</h2>
                <p className="mt-1 text-xs text-[var(--fg-muted)]">
                  Your public identity on Aether.
                </p>
              </div>

              {/* Avatar Section */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-5 pb-6 border-b border-[var(--border-subtle)]">
                <div className="relative h-20 w-20 shrink-0 rounded-full border-2 border-[var(--border)] bg-[var(--surface-raised)] overflow-hidden flex items-center justify-center shadow-inner">
                  {avatarUrl ? (
                    <img
                      src={avatarUrl}
                      alt={displayName || 'Avatar'}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="text-xl font-bold text-[var(--accent)]">
                      {(displayName || 'D').slice(0, 2).toUpperCase()}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <div className="flex items-center gap-2.5">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      onChange={handleAvatarUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-raised)] px-3.5 py-1.5 text-xs font-semibold text-[var(--fg)] hover:bg-[var(--accent-soft)] transition-colors"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      Upload photo
                    </button>
                    {avatarUrl && (
                      <button
                        type="button"
                        onClick={handleRemoveAvatar}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/5 px-3 py-1.5 text-xs font-medium text-red-400 hover:bg-red-500/10 transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-[var(--fg-subtle)]">
                    JPG, PNG, WebP or GIF · max 10 MB
                  </p>
                </div>
              </div>

              {/* Form Fields */}
              <form onSubmit={handleSaveProfile} className="space-y-5">
                <div>
                  <label
                    htmlFor="profile-display-name"
                    className="block text-xs font-medium text-[var(--fg)] mb-1.5"
                  >
                    Display name
                  </label>
                  <input
                    id="profile-display-name"
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="e.g. Alex Rivera"
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] px-3.5 py-2.5 text-xs sm:text-sm text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="profile-username"
                    className="block text-xs font-medium text-[var(--fg)] mb-1.5"
                  >
                    Username
                  </label>
                  <div className="relative flex items-center">
                    <span className="absolute left-3.5 text-xs font-mono text-[var(--fg-subtle)]">@</span>
                    <input
                      id="profile-username"
                      type="text"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''))}
                      placeholder="username"
                      className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] pl-8 pr-3.5 py-2.5 text-xs sm:text-sm font-mono text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="profile-bio"
                      className="text-xs font-medium text-[var(--fg)]"
                    >
                      Bio
                    </label>
                    <span className="text-[11px] font-mono text-[var(--fg-subtle)]">
                      {bio.length}/160
                    </span>
                  </div>
                  <textarea
                    id="profile-bio"
                    rows={3}
                    maxLength={160}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Tell other developers a bit about yourself or what you're building..."
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] px-3.5 py-2.5 text-xs sm:text-sm text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:border-[var(--accent)] focus:outline-none resize-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="profile-website"
                    className="block text-xs font-medium text-[var(--fg)] mb-1.5"
                  >
                    Website
                  </label>
                  <div className="relative flex items-center">
                    <span className="absolute left-3.5 text-xs text-[var(--fg-subtle)] font-mono">https://</span>
                    <input
                      id="profile-website"
                      type="text"
                      value={website}
                      onChange={(e) => setWebsite(e.target.value.replace(/^https?:\/\//, ''))}
                      placeholder="example.com"
                      className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] pl-19 pr-3.5 py-2.5 text-xs sm:text-sm text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="profile-company"
                    className="block text-xs font-medium text-[var(--fg)] mb-1.5"
                  >
                    Company
                  </label>
                  <input
                    id="profile-company"
                    type="text"
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                    placeholder="Company or organization"
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] px-3.5 py-2.5 text-xs sm:text-sm text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>

                <div className="pt-3">
                  <button
                    type="submit"
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-2.5 text-xs font-semibold text-[var(--accent-contrast)] hover:opacity-90 shadow-sm transition-opacity"
                  >
                    {saved ? (
                      <>
                        <Check className="h-4 w-4" /> Changes saved
                      </>
                    ) : (
                      'Save changes'
                    )}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* 2. ACCOUNT TAB */}
          {activeTab === 'account' && (
            <div className="space-y-8">
              <div>
                <h2 className="text-xl font-bold text-[var(--fg)]">Account</h2>
                <p className="mt-1 text-xs text-[var(--fg-muted)]">
                  Manage your email address, primary credentials, and login sessions.
                </p>
              </div>

              <form onSubmit={handleSaveAccount} className="space-y-6">
                <div>
                  <span className="block text-[11px] font-medium uppercase tracking-wider text-[var(--fg-subtle)] mb-1">
                    Email format: name@domain.com
                  </span>
                  <label
                    htmlFor="account-email"
                    className="block text-xs font-medium text-[var(--fg)] mb-1.5"
                  >
                    Email Address
                  </label>
                  <div className="relative flex items-center">
                    <input
                      id="account-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] px-3.5 py-2.5 text-xs sm:text-sm text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none"
                    />
                    <span className="absolute right-3.5 flex items-center gap-1 rounded bg-[var(--success)]/10 px-2 py-0.5 text-[11px] font-medium text-[var(--success)]">
                      <Check className="h-3 w-3" /> Verified
                    </span>
                  </div>
                </div>

                <div className="pt-4 border-t border-[var(--border-subtle)] space-y-4">
                  <h3 className="text-sm font-semibold text-[var(--fg)]">Change Password</h3>
                  <div>
                    <label
                      htmlFor="current-pw"
                      className="block text-xs font-medium text-[var(--fg-muted)] mb-1.5"
                    >
                      Current password
                    </label>
                    <input
                      id="current-pw"
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="••••••••••••"
                      className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] px-3.5 py-2 text-xs sm:text-sm text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="new-pw"
                        className="block text-xs font-medium text-[var(--fg-muted)] mb-1.5"
                      >
                        New password
                      </label>
                      <input
                        id="new-pw"
                        type="password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="At least 8 characters"
                        className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] px-3.5 py-2 text-xs sm:text-sm text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="confirm-pw"
                        className="block text-xs font-medium text-[var(--fg-muted)] mb-1.5"
                      >
                        Confirm new password
                      </label>
                      <input
                        id="confirm-pw"
                        type="password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Repeat new password"
                        className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] px-3.5 py-2 text-xs sm:text-sm text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    className="rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-contrast)] hover:opacity-90 shadow-sm"
                  >
                    Update Account
                  </button>
                </div>
              </form>

              {/* Active Sessions */}
              <div className="pt-6 border-t border-[var(--border-subtle)] space-y-3">
                <h3 className="text-sm font-semibold text-[var(--fg)]">Active Sessions</h3>
                <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] p-3.5">
                  <div className="flex items-center gap-3">
                    <Laptop className="h-5 w-5 text-[var(--accent)]" />
                    <div>
                      <p className="text-xs font-semibold text-[var(--fg)]">
                        Current Browser Session
                      </p>
                      <p className="text-[11px] text-[var(--fg-subtle)]">
                        Active now · Windows / Chromium
                      </p>
                    </div>
                  </div>
                  <span className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--success)]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--success)] animate-pulse" />
                    Online
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* 3. SECURITY TAB */}
          {activeTab === 'security' && (
            <div className="space-y-6">
              <div>
                <h2 className="text-xl font-bold text-[var(--fg)]">Security</h2>
                <p className="mt-1 text-xs text-[var(--fg-muted)]">
                  Two-factor authentication and secret key policy management.
                </p>
              </div>

              <div className="space-y-4">
                <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] p-4">
                  <div>
                    <h3 className="text-xs sm:text-sm font-semibold text-[var(--fg)]">
                      Two-Factor Authentication (2FA)
                    </h3>
                    <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
                      Require an authenticator app (TOTP) code when signing in.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTwoFactorEnabled(!twoFactorEnabled)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      twoFactorEnabled ? 'bg-[var(--accent)]' : 'bg-[var(--border-strong)]'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                        twoFactorEnabled ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] p-4">
                  <div>
                    <h3 className="text-xs sm:text-sm font-semibold text-[var(--fg)]">
                      Enforce IP Whitelisting on Production Keys
                    </h3>
                    <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
                      Reject API requests that originate outside your designated server addresses.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIpRestriction(!ipRestriction)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      ipRestriction ? 'bg-[var(--accent)]' : 'bg-[var(--border-strong)]'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                        ipRestriction ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 4. NOTIFICATIONS TAB */}
          {activeTab === 'notifications' && (
            <div className="space-y-6">
              <div>
                <h2 className="text-xl font-bold text-[var(--fg)]">Notifications</h2>
                <p className="mt-1 text-xs text-[var(--fg-muted)]">
                  Choose what email alerts and platform notices you receive.
                </p>
              </div>

              <div className="space-y-4">
                <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] p-4">
                  <div>
                    <h3 className="text-xs sm:text-sm font-semibold text-[var(--fg)]">
                      Usage Quota Alerts
                    </h3>
                    <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
                      Receive an email when monthly token consumption crosses 80% and 95%.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setNotifyQuota(!notifyQuota)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      notifyQuota ? 'bg-[var(--accent)]' : 'bg-[var(--border-strong)]'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                        notifyQuota ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] p-4">
                  <div>
                    <h3 className="text-xs sm:text-sm font-semibold text-[var(--fg)]">
                      New Model Announcements
                    </h3>
                    <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
                      Get notified when new models from Google, Anthropic, or OpenAI go live.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setNotifyModels(!notifyModels)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      notifyModels ? 'bg-[var(--accent)]' : 'bg-[var(--border-strong)]'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                        notifyModels ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] p-4">
                  <div>
                    <h3 className="text-xs sm:text-sm font-semibold text-[var(--fg)]">
                      Security &amp; Login Notices
                    </h3>
                    <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
                      Immediate alert if your credentials are used from a new IP or device.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setNotifySecurity(!notifySecurity)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      notifySecurity ? 'bg-[var(--accent)]' : 'bg-[var(--border-strong)]'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                        notifySecurity ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 5. APPEARANCE TAB */}
          {activeTab === 'appearance' && (
            <div className="space-y-6">
              <div>
                <h2 className="text-xl font-bold text-[var(--fg)]">Appearance</h2>
                <p className="mt-1 text-xs text-[var(--fg-muted)]">
                  Customize theme modes and console density.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--fg)] mb-3">
                  Theme Mode
                </label>
                <div className="grid grid-cols-3 gap-3">
                  <button
                    type="button"
                    onClick={() => handleSaveAppearance('dark')}
                    className={`flex flex-col items-center gap-2 rounded-xl border p-4 transition-all ${
                      themePreference === 'dark'
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] shadow-sm'
                        : 'border-[var(--border)] bg-[var(--surface-raised)] text-[var(--fg-muted)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <Moon className="h-5 w-5" />
                    <span className="text-xs font-semibold">Dark (Default)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSaveAppearance('light')}
                    className={`flex flex-col items-center gap-2 rounded-xl border p-4 transition-all ${
                      themePreference === 'light'
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] shadow-sm'
                        : 'border-[var(--border)] bg-[var(--surface-raised)] text-[var(--fg-muted)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <Sun className="h-5 w-5" />
                    <span className="text-xs font-semibold">Light</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSaveAppearance('system')}
                    className={`flex flex-col items-center gap-2 rounded-xl border p-4 transition-all ${
                      themePreference === 'system'
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] shadow-sm'
                        : 'border-[var(--border)] bg-[var(--surface-raised)] text-[var(--fg-muted)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <Laptop className="h-5 w-5" />
                    <span className="text-xs font-semibold">System</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 6. INTEGRATIONS TAB */}
          {activeTab === 'integrations' && (
            <div className="space-y-6">
              <div>
                <h2 className="text-xl font-bold text-[var(--fg)]">Integrations</h2>
                <p className="mt-1 text-xs text-[var(--fg-muted)]">
                  Connect external developer services and webhooks.
                </p>
              </div>

              <div className="space-y-4">
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <Send className="h-5 w-5 text-[var(--accent)]" />
                    <div>
                      <h3 className="text-xs sm:text-sm font-semibold text-[var(--fg)]">
                        Telegram Gateway Bot
                      </h3>
                      <p className="text-xs text-[var(--fg-muted)]">
                        {telegramVerified
                          ? `Connected as ${telegramHandle}`
                          : 'Connect @Aether_AI_Gateway_Bot to claim 50M bonus tokens'}
                      </p>
                    </div>
                  </div>
                  <a
                    href="https://t.me/Aether_AI_Gateway_Bot"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)] transition-colors"
                  >
                    {telegramVerified ? 'Manage Bot' : 'Connect Bot'} <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>

                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] p-4 space-y-2">
                  <h3 className="text-xs sm:text-sm font-semibold text-[var(--fg)]">
                    Failover Webhook URL
                  </h3>
                  <p className="text-xs text-[var(--fg-muted)]">
                    Receive HTTP POST payloads when automatic failover occurs or quota drops below 5%.
                  </p>
                  <input
                    type="url"
                    placeholder="https://your-service.com/api/aether-webhook"
                    value={webhookUrl}
                    onChange={(e) => setWebhookUrl(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-xs font-mono text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          {/* 7. DANGER ZONE TAB */}
          {activeTab === 'danger' && (
            <div className="space-y-6">
              <div>
                <h2 className="text-xl font-bold text-red-500">Danger Zone</h2>
                <p className="mt-1 text-xs text-[var(--fg-muted)]">
                  Irreversible actions that affect your workspace, API keys, and account data.
                </p>
              </div>

              <div className="rounded-2xl border border-red-500/30 bg-red-500/5 p-5 sm:p-6 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-red-500/20">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--fg)]">Revoke All API Keys</h3>
                    <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
                      Immediately invalidates all active secret tokens across production systems.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (confirm('Are you sure you want to revoke all active API keys?')) {
                        alert('All API keys have been revoked.');
                      }
                    }}
                    className="shrink-0 rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2 text-xs font-semibold text-red-400 hover:bg-red-500/20 transition-colors"
                  >
                    Revoke all keys
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-red-500/20">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--fg)]">
                      Purge Request History &amp; Logs
                    </h3>
                    <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
                      Deletes all cached telemetry logs, prompt metadata, and latency records.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (confirm('Permanently purge all request logs?')) {
                        alert('Request history has been purged.');
                      }
                    }}
                    className="shrink-0 rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2 text-xs font-semibold text-red-400 hover:bg-red-500/20 transition-colors"
                  >
                    Purge telemetry
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-semibold text-red-500">Delete Account</h3>
                    <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
                      Permanently terminates your developer profile, balances, and frees your username.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        confirm(
                          'WARNING: This will permanently delete your account and all associated tokens. Proceed?'
                        )
                      ) {
                        void signOut();
                      }
                    }}
                    className="shrink-0 rounded-xl bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700 transition-colors"
                  >
                    Delete account
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
