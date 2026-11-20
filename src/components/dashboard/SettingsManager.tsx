'use client';

import React, { useEffect, useState, useRef } from 'react';
import {
  User,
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
  Mail,
  Send,
} from 'lucide-react';
import { useTheme } from '@/components/theme/ThemeProvider';
import { useDashboardSession } from './DashboardSessionProvider';
import { getUserProfile, saveUserProfile } from '@/lib/auth/user-context';
import { fetchApiKeys, revokeApiKey } from './api';
import { getSupabase, signOut } from '@/lib/supabase/client';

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
  const { theme, setTheme } = useTheme();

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
  const [sessionEnv, setSessionEnv] = useState('Active Web Browser Session');

  // Security & notification toggles (workspace UI preferences)
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(false);
  const [ipRestriction, setIpRestriction] = useState(false);
  const [notifyQuota, setNotifyQuota] = useState(true);
  const [notifyModels, setNotifyModels] = useState(true);
  const [notifySecurity, setNotifySecurity] = useState(true);

  // Integrations state
  const [telegramHandle, setTelegramHandle] = useState('');
  const [telegramVerified, setTelegramVerified] = useState(false);
  const [webhookUrl, setWebhookUrl] = useState('');

  // Danger zone inline confirmations
  const [confirmRevokeAll, setConfirmRevokeAll] = useState(false);
  const [revokingAll, setRevokingAll] = useState(false);
  const [confirmClearCache, setConfirmClearCache] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);

  // UI state
  const [saved, setSaved] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const local = getUserProfile();
    setDisplayName(local.name || 'Developer');
    setEmail(local.email || 'developer@aether.build');

    try {
      const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
      const os = ua.includes('Mac')
        ? 'macOS'
        : ua.includes('Linux')
          ? 'Linux'
          : ua.includes('Windows')
            ? 'Windows'
            : 'Web';
      const browser = ua.includes('Firefox')
        ? 'Firefox'
        : ua.includes('Edg')
          ? 'Edge'
          : ua.includes('Chrome')
            ? 'Chrome'
            : ua.includes('Safari')
              ? 'Safari'
              : 'Browser';
      setSessionEnv(`Active now · ${os} / ${browser}`);

      const savedBio = localStorage.getItem('aether.profile.bio') || '';
      const savedUser = localStorage.getItem('aether.profile.username') || 'aether_dev';
      const savedWeb = localStorage.getItem('aether.profile.website') || '';
      const savedComp = localStorage.getItem('aether.profile.company') || '';
      const savedAvatar = localStorage.getItem('aether.profile.avatar');
      const savedPrefsRaw = localStorage.getItem('aether.pref.settings');

      if (savedBio) setBio(savedBio);
      if (savedUser) setUsername(savedUser);
      if (savedWeb) setWebsite(savedWeb);
      if (savedComp) setCompany(savedComp);
      if (savedAvatar) setAvatarUrl(savedAvatar);
      if (savedPrefsRaw) {
        const parsed = JSON.parse(savedPrefsRaw) as Partial<{
          twoFactorEnabled: boolean;
          ipRestriction: boolean;
          notifyQuota: boolean;
          notifyModels: boolean;
          notifySecurity: boolean;
          webhookUrl: string;
        }>;
        if (typeof parsed.twoFactorEnabled === 'boolean') setTwoFactorEnabled(parsed.twoFactorEnabled);
        if (typeof parsed.ipRestriction === 'boolean') setIpRestriction(parsed.ipRestriction);
        if (typeof parsed.notifyQuota === 'boolean') setNotifyQuota(parsed.notifyQuota);
        if (typeof parsed.notifyModels === 'boolean') setNotifyModels(parsed.notifyModels);
        if (typeof parsed.notifySecurity === 'boolean') setNotifySecurity(parsed.notifySecurity);
        if (typeof parsed.webhookUrl === 'string') setWebhookUrl(parsed.webhookUrl);
      }
    } catch {
      // Ignore
    }
  }, []);

  const persistPrefs = (patch: Record<string, unknown>) => {
    try {
      const currentRaw = localStorage.getItem('aether.pref.settings');
      const current = currentRaw ? (JSON.parse(currentRaw) as Record<string, unknown>) : {};
      localStorage.setItem('aether.pref.settings', JSON.stringify({ ...current, ...patch }));
    } catch {
      // Ignore
    }
  };

  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [serverEmail, setServerEmail] = useState('');

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    };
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
        if (meRes.data.email) {
          setEmail(meRes.data.email);
          setServerEmail(meRes.data.email);
        }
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

  const showFeedback = (msg: string, ms = 2400) => {
    setErrorMessage(null);
    setSaved(true);
    setFeedbackMessage(msg);
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = setTimeout(() => {
      setSaved(false);
      setFeedbackMessage(null);
      feedbackTimerRef.current = null;
    }, ms);
  };

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 200 * 1024) {
      setErrorMessage('Photo must be smaller than 200 KB to fit in browser storage.');
      return;
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      const res = event.target?.result as string;
      if (res) {
        try {
          localStorage.setItem('aether.profile.avatar', res);
          setAvatarUrl(res);
          setErrorMessage(null);
        } catch {
          setErrorMessage('Photo is too large for browser storage. Choose a smaller image.');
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

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = displayName.trim() || 'Developer';
    const current = getUserProfile();
    saveUserProfile({
      ...current,
      name: trimmedName,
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

    if (token) {
      try {
        const res = await fetch('/api/auth/sync', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ name: trimmedName }),
        });
        if (!res.ok) {
          setErrorMessage('Saved locally, but failed to sync display name with your account.');
          return;
        }
      } catch {
        setErrorMessage('Saved locally, but failed to sync display name with your account.');
        return;
      }
    }

    showFeedback('Profile saved.');
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    const trimmedEmail = email.trim();
    const emailChanged = Boolean(trimmedEmail && serverEmail && trimmedEmail.toLowerCase() !== serverEmail.toLowerCase());
    const passwordChanged = Boolean(newPassword);

    if (passwordChanged && newPassword !== confirmPassword) {
      setErrorMessage('New password and confirmation do not match.');
      return;
    }
    if (passwordChanged && newPassword.length < 8) {
      setErrorMessage('New password must be at least 8 characters.');
      return;
    }

    if (!emailChanged && !passwordChanged) {
      showFeedback('No account changes to update.');
      return;
    }

    const client = getSupabase();
    if (!client) {
      setErrorMessage('Authentication service is not configured for account credential updates.');
      return;
    }

    const updates: { email?: string; password?: string } = {};
    if (emailChanged) updates.email = trimmedEmail;
    if (passwordChanged) updates.password = newPassword;

    const { error } = await client.auth.updateUser(updates);
    if (error) {
      setErrorMessage(error.message || 'Could not update account credentials.');
      return;
    }

    const current = getUserProfile();
    saveUserProfile({
      ...current,
      email: trimmedEmail || current.email,
    });
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    if (emailChanged && passwordChanged) {
      showFeedback('Password updated. Check your new email inbox to confirm the address change.', 4000);
    } else if (emailChanged) {
      showFeedback('Confirmation link sent to your new email address.', 4000);
    } else {
      showFeedback('Password updated.');
    }
  };

  const handleSaveAppearance = (mode: 'system' | 'dark' | 'light') => {
    setTheme(mode);
    showFeedback(`Theme switched to ${mode}.`, 1800);
  };

  const handleRevokeAllKeys = async () => {
    if (!token || revokingAll) return;
    setRevokingAll(true);
    setErrorMessage(null);
    try {
      const list = await fetchApiKeys(token);
      const active = list.filter((k) => !k.revokedAt);
      if (active.length === 0) {
        setConfirmRevokeAll(false);
        showFeedback('No active API keys needed to be revoked.');
        return;
      }
      await Promise.all(active.map((k) => revokeApiKey(token, k.id)));
      setConfirmRevokeAll(false);
      showFeedback(`Revoked ${active.length} active API key${active.length === 1 ? '' : 's'}.`, 3500);
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not revoke your active API keys.'
      );
    } finally {
      setRevokingAll(false);
    }
  };

  const handleClearLocalCache = () => {
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('aether.')) {
          keysToRemove.push(key);
        }
      }
      keysToRemove.forEach((k) => localStorage.removeItem(k));
    } catch {
      // Ignore
    }
    setBio('');
    setWebsite('');
    setCompany('');
    setAvatarUrl(null);
    setWebhookUrl('');
    setConfirmClearCache(false);
    showFeedback('Local workspace cache and browser preferences cleared.', 3000);
  };

  const navItems: { id: SettingsTab; label: string; icon: React.ComponentType<{ className?: string; strokeWidth?: number }> }[] = [
    { id: 'profile', label: 'Profile', icon: User },
    { id: 'account', label: 'Account', icon: Mail },
    { id: 'security', label: 'Security', icon: ShieldCheck },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'appearance', label: 'Appearance', icon: Palette },
    { id: 'integrations', label: 'Integrations', icon: Layers },
  ];

  return (
    <div className="space-y-6 pb-20">
      {/* Page Header */}
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-medium tracking-[-0.02em] text-[var(--fg)]">
          Settings
        </h1>
        <p className="mt-1 text-sm text-[var(--fg-muted)]">
          Developer profile, security preferences, and workspace controls
        </p>
      </div>

      {feedbackMessage && (
        <div className="flex items-center gap-2.5 rounded-xl border border-[var(--success)]/40 bg-[var(--success-subtle)] px-4 py-2.5 text-xs text-[var(--success)]">
          <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
          <span>{feedbackMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-subtle)] px-4 py-2.5 text-xs text-[var(--danger)]"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Main Container: Left Tabs + Right Content */}
      <div className="grid grid-cols-1 md:grid-cols-[220px_1fr] lg:grid-cols-[240px_1fr] gap-5 md:gap-8 items-start">
        <nav
          aria-label="Settings navigation"
          className="flex flex-wrap md:flex-nowrap md:flex-col items-center md:items-stretch gap-1"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`shrink-0 whitespace-nowrap md:w-full flex items-center gap-2.5 px-3 h-9 rounded-lg text-xs font-medium transition-colors text-left ${
                  active
                    ? 'aether-row-active border border-[var(--border)] bg-[var(--surface-raised)] text-[var(--accent)]'
                    : 'text-[var(--fg-muted)] hover:text-[var(--fg)] hover:bg-[var(--surface)]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" strokeWidth={1.5} />
                <span>{item.label}</span>
              </button>
            );
          })}

          <div className="md:pt-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('danger')}
              className={`shrink-0 whitespace-nowrap md:w-full flex items-center gap-2.5 px-3 h-9 rounded-lg text-xs font-medium transition-colors text-left text-[var(--danger)] hover:bg-[var(--danger-subtle)] ${
                activeTab === 'danger' ? 'bg-[var(--danger-subtle)] border border-[var(--danger)]/35' : ''
              }`}
            >
              <AlertTriangle className="w-4 h-4 shrink-0 text-[var(--danger)]" strokeWidth={1.5} aria-hidden="true" />
              <span>Danger zone</span>
            </button>
          </div>
        </nav>

        {/* Right Content Area */}
        <div className="min-w-0 aether-card p-6 sm:p-8">
          {/* 1. PROFILE TAB */}
          {activeTab === 'profile' && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-lg font-medium text-[var(--fg)]">Profile</h2>
                <p className="mt-1 text-xs text-[var(--fg-muted)]">
                  Your public identity on Aether
                </p>
              </div>

              {/* Avatar Section */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-5 pb-6 border-b border-[var(--border-subtle)]">
                <div className="relative h-20 w-20 shrink-0 rounded-full border border-[var(--border)] bg-[var(--bg-main)] overflow-hidden flex items-center justify-center">
                  {avatarUrl ? (
                    <img
                      src={avatarUrl}
                      alt={displayName || 'Avatar'}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="font-display text-lg font-medium text-[var(--accent)]">
                      {(displayName || 'D').slice(0, 2).toUpperCase()}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <div className="flex items-center gap-2">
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
                      className="btn btn-sm"
                    >
                      <Upload className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                      Upload photo
                    </button>
                    {avatarUrl && (
                      <button
                        type="button"
                        onClick={handleRemoveAvatar}
                        className="btn btn-sm text-[var(--danger)] border-[var(--danger)]/35 bg-[var(--danger-subtle)]"
                      >
                        <Trash2 className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                        Remove
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-[var(--fg-subtle)]">
                    JPG, PNG, WebP, or GIF up to 200 KB
                  </p>
                </div>
              </div>

              {/* Form Fields */}
              <form onSubmit={handleSaveProfile} className="space-y-4">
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
                    placeholder="Alex Rivera"
                    className="w-full h-10 rounded-lg border border-[var(--border)] bg-[var(--bg-main)] px-3.5 text-sm text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:border-[var(--accent)] focus:outline-none"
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
                      className="w-full h-10 rounded-lg border border-[var(--border)] bg-[var(--bg-main)] pl-8 pr-3.5 text-sm font-mono text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:border-[var(--accent)] focus:outline-none"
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
                    <span className="text-xs font-mono tabular-nums text-[var(--fg-subtle)]">
                      {bio.length}/160
                    </span>
                  </div>
                  <textarea
                    id="profile-bio"
                    rows={3}
                    maxLength={160}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Short developer bio"
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg-main)] px-3.5 py-2.5 text-sm text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:border-[var(--accent)] focus:outline-none resize-none"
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
                      className="w-full h-10 rounded-lg border border-[var(--border)] bg-[var(--bg-main)] pl-19 pr-3.5 text-sm text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:border-[var(--accent)] focus:outline-none"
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
                    className="w-full h-10 rounded-lg border border-[var(--border)] bg-[var(--bg-main)] px-3.5 text-sm text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>

                <div className="pt-2">
                  <button type="submit" className="btn btn-primary btn-sm">
                    {saved ? (
                      <>
                        <Check className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" /> Changes saved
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
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-lg font-medium text-[var(--fg)]">Account</h2>
                <p className="mt-1 text-xs text-[var(--fg-muted)]">
                  Email address, credentials, and active sessions
                </p>
              </div>

              <form onSubmit={handleSaveAccount} className="space-y-5">
                <div>
                  <label
                    htmlFor="account-email"
                    className="block text-xs font-medium text-[var(--fg)] mb-1.5"
                  >
                    Email address
                  </label>
                  <div className="relative flex items-center">
                    <input
                      id="account-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full h-10 rounded-lg border border-[var(--border)] bg-[var(--bg-main)] px-3.5 pr-24 text-sm text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none"
                    />
                    <span className="absolute right-3 flex items-center gap-1 text-xs font-medium text-[var(--success)]">
                      <Check className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" /> Verified
                    </span>
                  </div>
                </div>

                <div className="pt-4 border-t border-[var(--border-subtle)] space-y-4">
                  <h3 className="text-sm font-medium text-[var(--fg)]">Change password</h3>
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
                      placeholder="Current password"
                      className="w-full h-10 rounded-lg border border-[var(--border)] bg-[var(--bg-main)] px-3.5 text-sm text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:border-[var(--accent)] focus:outline-none"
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
                        className="w-full h-10 rounded-lg border border-[var(--border)] bg-[var(--bg-main)] px-3.5 text-sm text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:border-[var(--accent)] focus:outline-none"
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
                        className="w-full h-10 rounded-lg border border-[var(--border)] bg-[var(--bg-main)] px-3.5 text-sm text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:border-[var(--accent)] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                <div className="pt-2">
                  <button type="submit" className="btn btn-primary btn-sm">
                    Update account
                  </button>
                </div>
              </form>

              {/* Active Sessions */}
              <div className="pt-6 border-t border-[var(--border-subtle)] space-y-3">
                <h3 className="text-sm font-medium text-[var(--fg)]">Active sessions</h3>
                <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg-main)] p-4">
                  <div className="flex items-center gap-3">
                    <Laptop className="w-4 h-4 text-[var(--fg-muted)]" strokeWidth={1.5} aria-hidden="true" />
                    <div>
                      <p className="text-xs font-medium text-[var(--fg)]">
                        Current browser session
                      </p>
                      <p className="text-xs text-[var(--fg-subtle)]">
                        {sessionEnv}
                      </p>
                    </div>
                  </div>
                  <span className="flex items-center gap-1.5 text-xs font-mono text-[var(--success)]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--success)]" aria-hidden="true" />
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
                <h2 className="font-display text-lg font-medium tracking-[-0.015em] text-[var(--fg)]">
                  Security
                </h2>
                <p className="mt-1 text-xs text-[var(--fg-muted)]">
                  Browser workspace security policies and local session preferences.
                </p>
              </div>

              <div className="space-y-3">
                <div className="aether-card flex items-center justify-between gap-4 p-4">
                  <div>
                    <h3 className="text-xs sm:text-sm font-medium text-[var(--fg)]">
                      Require 2FA check reminder
                    </h3>
                    <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
                      Prompt verification status reminders when managing sensitive API credentials.
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-pressed={twoFactorEnabled}
                    onClick={() => {
                      const next = !twoFactorEnabled;
                      setTwoFactorEnabled(next);
                      persistPrefs({ twoFactorEnabled: next });
                      showFeedback('Security preference updated.');
                    }}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none ${
                      twoFactorEnabled ? 'bg-[var(--accent)]' : 'bg-[var(--border-strong)]'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                        twoFactorEnabled ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                <div className="aether-card flex items-center justify-between gap-4 p-4">
                  <div>
                    <h3 className="text-xs sm:text-sm font-medium text-[var(--fg)]">
                      Key budget lock reminder
                    </h3>
                    <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
                      Recommend setting a monthly token budget when creating new production keys.
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-pressed={ipRestriction}
                    onClick={() => {
                      const next = !ipRestriction;
                      setIpRestriction(next);
                      persistPrefs({ ipRestriction: next });
                      showFeedback('Key policy preference updated.');
                    }}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none ${
                      ipRestriction ? 'bg-[var(--accent)]' : 'bg-[var(--border-strong)]'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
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
                <h2 className="font-display text-lg font-medium tracking-[-0.015em] text-[var(--fg)]">
                  Notifications
                </h2>
                <p className="mt-1 text-xs text-[var(--fg-muted)]">
                  Choose which alerts and announcements are highlighted in your dashboard.
                </p>
              </div>

              <div className="space-y-3">
                <div className="aether-card flex items-center justify-between gap-4 p-4">
                  <div>
                    <h3 className="text-xs sm:text-sm font-medium text-[var(--fg)]">
                      Usage quota alerts
                    </h3>
                    <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
                      Highlight when daily or monthly token consumption crosses 80% and 95%.
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-pressed={notifyQuota}
                    onClick={() => {
                      const next = !notifyQuota;
                      setNotifyQuota(next);
                      persistPrefs({ notifyQuota: next });
                      showFeedback('Notification preference saved.');
                    }}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none ${
                      notifyQuota ? 'bg-[var(--accent)]' : 'bg-[var(--border-strong)]'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                        notifyQuota ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                <div className="aether-card flex items-center justify-between gap-4 p-4">
                  <div>
                    <h3 className="text-xs sm:text-sm font-medium text-[var(--fg)]">
                      New model announcements
                    </h3>
                    <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
                      Show updates when newly synced models go live in the gateway catalog.
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-pressed={notifyModels}
                    onClick={() => {
                      const next = !notifyModels;
                      setNotifyModels(next);
                      persistPrefs({ notifyModels: next });
                      showFeedback('Notification preference saved.');
                    }}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none ${
                      notifyModels ? 'bg-[var(--accent)]' : 'bg-[var(--border-strong)]'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                        notifyModels ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                <div className="aether-card flex items-center justify-between gap-4 p-4">
                  <div>
                    <h3 className="text-xs sm:text-sm font-medium text-[var(--fg)]">
                      Security &amp; login notices
                    </h3>
                    <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
                      Surface security notices for key creation and revocation events.
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-pressed={notifySecurity}
                    onClick={() => {
                      const next = !notifySecurity;
                      setNotifySecurity(next);
                      persistPrefs({ notifySecurity: next });
                      showFeedback('Notification preference saved.');
                    }}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none ${
                      notifySecurity ? 'bg-[var(--accent)]' : 'bg-[var(--border-strong)]'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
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
                <h2 className="font-display text-lg font-medium tracking-[-0.015em] text-[var(--fg)]">
                  Appearance
                </h2>
                <p className="mt-1 text-xs text-[var(--fg-muted)]">
                  Switch between dark, light, or system theme across the whole site immediately.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--fg)] mb-3">
                  Theme mode
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <button
                    type="button"
                    onClick={() => handleSaveAppearance('dark')}
                    aria-pressed={theme === 'dark'}
                    className={`flex flex-col items-center gap-2 rounded-xl border p-4 transition-colors ${
                      theme === 'dark'
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'border-[var(--border)] bg-[var(--surface-raised)] text-[var(--fg-muted)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <Moon className="h-4 w-4" strokeWidth={1.5} />
                    <span className="text-xs font-medium">Dark</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSaveAppearance('light')}
                    aria-pressed={theme === 'light'}
                    className={`flex flex-col items-center gap-2 rounded-xl border p-4 transition-colors ${
                      theme === 'light'
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'border-[var(--border)] bg-[var(--surface-raised)] text-[var(--fg-muted)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <Sun className="h-4 w-4" strokeWidth={1.5} />
                    <span className="text-xs font-medium">Light</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSaveAppearance('system')}
                    aria-pressed={theme === 'system'}
                    className={`flex flex-col items-center gap-2 rounded-xl border p-4 transition-colors ${
                      theme === 'system'
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'border-[var(--border)] bg-[var(--surface-raised)] text-[var(--fg-muted)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <Laptop className="h-4 w-4" strokeWidth={1.5} />
                    <span className="text-xs font-medium">System</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 6. INTEGRATIONS TAB */}
          {activeTab === 'integrations' && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-lg font-medium tracking-[-0.015em] text-[var(--fg)]">
                  Integrations
                </h2>
                <p className="mt-1 text-xs text-[var(--fg-muted)]">
                  Connect external developer services and save local integration preferences.
                </p>
              </div>

              <div className="space-y-3">
                <div className="aether-card p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <Send className="h-4 w-4 shrink-0 text-[var(--fg-muted)]" strokeWidth={1.5} />
                    <div>
                      <h3 className="text-xs sm:text-sm font-medium text-[var(--fg)]">
                        Telegram gateway bot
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
                    className="btn btn-sm inline-flex items-center gap-1.5"
                  >
                    {telegramVerified ? 'Manage bot' : 'Connect bot'}{' '}
                    <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.5} />
                  </a>
                </div>

                <div className="aether-card p-4 space-y-3">
                  <div>
                    <h3 className="text-xs sm:text-sm font-medium text-[var(--fg)]">
                      Failover webhook URL
                    </h3>
                    <p className="text-xs text-[var(--fg-muted)] mt-0.5">
                      Store an endpoint URL for testing failover and quota alert payloads.
                    </p>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="url"
                      placeholder="https://your-service.com/api/aether-webhook"
                      value={webhookUrl}
                      onChange={(e) => setWebhookUrl(e.target.value)}
                      className="flex-1 h-9 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-mono text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:border-[var(--accent)] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        persistPrefs({ webhookUrl: webhookUrl.trim() });
                        showFeedback('Webhook URL saved to browser workspace.');
                      }}
                      className="btn btn-primary btn-sm shrink-0"
                    >
                      Save URL
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 7. DANGER ZONE TAB */}
          {activeTab === 'danger' && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-lg font-medium tracking-[-0.015em] text-[var(--danger)]">
                  Danger zone
                </h2>
                <p className="mt-1 text-xs text-[var(--fg-muted)]">
                  Sensitive actions affecting active API keys, browser workspace caches, and your current session.
                </p>
              </div>

              <div className="rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger-subtle)] p-5 sm:p-6 space-y-6">
                {/* Revoke All API Keys */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-[var(--danger)]/20">
                  <div>
                    <h3 className="text-sm font-medium text-[var(--fg)]">Revoke all active API keys</h3>
                    <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
                      Immediately invalidates every active gateway API key on your account so any request using them receives HTTP 401.
                    </p>
                  </div>
                  {confirmRevokeAll ? (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setConfirmRevokeAll(false)}
                        disabled={revokingAll}
                        className="btn btn-sm"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRevokeAllKeys()}
                        disabled={revokingAll}
                        className="inline-flex h-8 items-center rounded-lg bg-[var(--danger)] px-3 text-xs font-medium text-white hover:opacity-90 disabled:opacity-60 transition-opacity"
                      >
                        {revokingAll ? 'Revoking' : 'Confirm revoke all'}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmRevokeAll(true)}
                      className="shrink-0 inline-flex h-8 items-center rounded-lg border border-[var(--danger)]/40 bg-[var(--surface)] px-3 text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger)]/10 transition-colors"
                    >
                      Revoke all keys
                    </button>
                  )}
                </div>

                {/* Clear Browser Cache */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-[var(--danger)]/20">
                  <div>
                    <h3 className="text-sm font-medium text-[var(--fg)]">
                      Clear local workspace cache
                    </h3>
                    <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
                      Removes cached dashboard metrics, onboarding progress, avatar, and local browser preferences without affecting server logs.
                    </p>
                  </div>
                  {confirmClearCache ? (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setConfirmClearCache(false)}
                        className="btn btn-sm"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleClearLocalCache}
                        className="inline-flex h-8 items-center rounded-lg bg-[var(--danger)] px-3 text-xs font-medium text-white hover:opacity-90 transition-opacity"
                      >
                        Clear cache
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmClearCache(true)}
                      className="shrink-0 inline-flex h-8 items-center rounded-lg border border-[var(--danger)]/40 bg-[var(--surface)] px-3 text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger)]/10 transition-colors"
                    >
                      Clear local cache
                    </button>
                  )}
                </div>

                {/* Sign out / Account Deletion */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-medium text-[var(--danger)]">Sign out session</h3>
                    <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
                      Sign out from this browser session now, or contact support for full database account erasure.
                    </p>
                  </div>
                  {confirmSignOut ? (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setConfirmSignOut(false)}
                        className="btn btn-sm"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => void signOut()}
                        className="inline-flex h-8 items-center rounded-lg bg-[var(--danger)] px-3 text-xs font-medium text-white hover:opacity-90 transition-opacity"
                      >
                        Sign out now
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmSignOut(true)}
                      className="shrink-0 inline-flex h-8 items-center rounded-lg bg-[var(--danger)] px-3 text-xs font-medium text-white hover:opacity-90 transition-opacity"
                    >
                      Sign out session
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
