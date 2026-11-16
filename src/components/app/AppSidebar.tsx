'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  BookOpen,
  CreditCard,
  Gift,
  KeyRound,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShieldCheck,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import { signOut } from '@/lib/supabase/client';

/**
 * The application sidebar.
 *
 * The playground and the account pages are where somebody actually works, so
 * they get their own navigation rather than the marketing header. Public model
 * browsing (/models), rankings (/rankings), and status (/status) live in the
 * top bar so the sidebar stays focused on workspace, API, and personal tools.
 */

interface AccountInfo {
  email: string | null;
  name: string | null;
  role: string;
  plan: string;
  isAdmin: boolean;
}

let cachedSidebarAccount: AccountInfo | null = null;

const WORKSPACE_ITEMS = [
  { label: 'Overview', href: '/dashboard', icon: LayoutDashboard },
  { label: 'AI Chat', href: '/chat', icon: MessageSquare },
  { label: 'Playground', href: '/playground', icon: Layers },
];

const API_ITEMS = [
  { label: 'API Keys', href: '/dashboard/api-keys', icon: KeyRound },
  { label: 'Usage & Logs', href: '/dashboard/usage', icon: Activity },
  { label: 'Wallet & Billing', href: '/dashboard/wallet', icon: Wallet },
  { label: 'Free Rewards', href: '/dashboard/rewards', icon: Gift },
  { label: 'Docs', href: '/docs', icon: BookOpen },
];

const PERSONAL_ITEMS = [
  { label: 'Settings', href: '/dashboard/settings', icon: Settings },
  { label: 'Admin', href: '/admin', icon: ShieldCheck, adminOnly: true },
];

const MOBILE_TABS = [
  { label: 'Overview', href: '/dashboard', icon: LayoutDashboard },
  { label: 'Chat', href: '/chat', icon: MessageSquare },
  { label: 'Keys', href: '/dashboard/api-keys', icon: KeyRound },
  { label: 'Usage', href: '/dashboard/usage', icon: Activity },
];

const STORAGE_KEY = 'aether.sidebar.collapsed';

function isActive(pathname: string, href: string): boolean {
  if (href === '/dashboard') return pathname === '/dashboard';
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppSidebar() {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [account, setAccount] = useState<AccountInfo | null>(cachedSidebarAccount);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(STORAGE_KEY) === '1');
    } catch {
      // A browser with no storage still gets a sidebar.
    }
  }, []);

  useEffect(() => {
    if (cachedSidebarAccount) {
      setAccount(cachedSidebarAccount);
    }
    let cancelled = false;
    const token = sessionToken();
    if (!token) return;

    fetch('/api/me', { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { data?: AccountInfo } | null) => {
        if (!cancelled && body?.data) {
          cachedSidebarAccount = body.data;
          setAccount(body.data);
        }
      })
      .catch(() => {
        // The sidebar works without it.
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const toggle = () => {
    setCollapsed((value) => {
      const next = !value;
      try {
        localStorage.setItem(STORAGE_KEY, next ? '1' : '0');
      } catch {
        // The fold still works for this visit.
      }
      return next;
    });
  };

  const renderItem = (
    item: { label: string; href: string; icon: typeof KeyRound; adminOnly?: boolean },
    active: boolean,
    forceExpanded = false
  ) => {
    if (item.adminOnly && !account?.isAdmin) return null;
    const isCollapsed = collapsed && !forceExpanded;

    const Icon = item.icon;
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={active ? 'page' : undefined}
        title={isCollapsed ? item.label : undefined}
        className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] font-medium transition-all hover:bg-[var(--bg-surface)] ${
          isCollapsed ? 'justify-center px-0' : ''
        }`}
        style={{
          color: active ? 'var(--accent)' : 'var(--text-secondary)',
          background: active ? 'var(--accent-subtle)' : 'transparent',
          border: active ? '1px solid var(--border-strong)' : '1px solid transparent',
        }}
      >
        <Icon
          className="w-4 h-4 shrink-0"
          style={{ color: active ? 'var(--accent)' : 'var(--text-muted)' }}
          aria-hidden="true"
        />
        {isCollapsed ? null : <span className="truncate">{item.label}</span>}
      </Link>
    );
  };

  const section = (title: string, items: typeof WORKSPACE_ITEMS, forceExpanded = false) => {
    const isCollapsed = collapsed && !forceExpanded;
    if (isCollapsed) {
      return (
        <div className="space-y-1">
          <div className="h-px mx-2 my-1.5" style={{ background: 'var(--border-color)' }} aria-hidden="true" />
          {items.map((item) => renderItem(item, isActive(pathname, item.href), false))}
        </div>
      );
    }
    return (
      <nav className="space-y-1">
        <p
          className="text-[10px] font-mono uppercase tracking-wider px-3 mb-1.5"
          style={{ color: 'var(--text-muted)' }}
        >
          {title}
        </p>
        {items.map((item) => renderItem(item, isActive(pathname, item.href), forceExpanded))}
      </nav>
    );
  };

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={`hidden md:flex shrink-0 flex-col border-r transition-[width] duration-200 ${
          collapsed ? 'w-14' : 'w-56 lg:w-60'
        }`}
        style={{ borderColor: 'var(--border-color)', background: 'var(--bg-sidebar)' }}
        aria-label="Application"
      >
        <div
          className={`flex items-center h-14 border-b ${collapsed ? 'justify-center px-2' : 'px-4 gap-2'}`}
          style={{ borderColor: 'var(--border-color)' }}
        >
          {collapsed ? null : (
            <Link href="/" className="flex items-center gap-2.5 min-w-0">
              <Logo size="sm" />
              <span className="text-sm font-semibold tracking-tight">Aether Console</span>
            </Link>
          )}
          {collapsed ? (
            <Link href="/" aria-label="Aether home" className="shrink-0">
              <Logo size="sm" />
            </Link>
          ) : null}

          <button
            type="button"
            onClick={toggle}
            className={`p-1.5 rounded-lg transition-colors hover:bg-[var(--bg-surface)] ${
              collapsed ? '' : 'ml-auto'
            }`}
            style={{ color: 'var(--text-muted)' }}
            aria-label={collapsed ? 'Expand the sidebar' : 'Collapse the sidebar'}
            aria-expanded={!collapsed}
          >
            {collapsed ? (
              <PanelLeftOpen className="w-4 h-4" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {section('Workspace', WORKSPACE_ITEMS)}
          {section('API & Telemetry', API_ITEMS)}
          {section('Account', PERSONAL_ITEMS)}

          {collapsed ? (
            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined') {
                  window.dispatchEvent(new CustomEvent('aether:open-announcements'));
                }
              }}
              title="Announcements & Live Models"
              className="w-full flex items-center justify-center p-2 rounded-xl text-[var(--text-secondary)] hover:text-[var(--accent)] hover:bg-[var(--bg-surface)] transition-colors"
            >
              <Sparkles className="w-4 h-4 text-[var(--accent)]" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined') {
                  window.dispatchEvent(new CustomEvent('aether:open-announcements'));
                }
              }}
              className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-[12.5px] font-medium border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--accent)] hover:border-[var(--border-strong)] transition-all text-left"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Sparkles className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                <span className="truncate">What&apos;s Live</span>
              </div>
              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[var(--accent-subtle)] text-[var(--accent)] shrink-0">
                Models
              </span>
            </button>
          )}

          {collapsed ? null : (
            <div
              className="rounded-2xl border p-3.5 space-y-2.5"
              style={{
                borderColor: 'var(--border-strong)',
                background: 'linear-gradient(155deg, var(--accent-subtle), var(--bg-surface))',
              }}
            >
              <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--accent)' }}>
                <Gift className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Free Token Rewards</span>
              </div>
              <p className="text-[11.5px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                Verify Telegram for +50M free tokens or invite friends for +5M each.
              </p>
              <Link
                href="/dashboard/rewards"
                className="block w-full text-center py-1.5 px-3 rounded-xl text-xs font-semibold transition-opacity hover:opacity-90"
                style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
              >
                Claim Rewards →
              </Link>
            </div>
          )}

          {collapsed ? null : (
            <div
              className="rounded-xl border p-3 space-y-2"
              style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
            >
              <div className="min-w-0">
                <p
                  className="text-[10px] font-mono uppercase tracking-wider"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Signed in
                </p>
                <p
                  className="text-[12px] truncate mt-0.5 font-medium"
                  style={{ color: 'var(--text-primary)' }}
                  title={account?.email || undefined}
                >
                  {account?.email || 'Developer'}
                </p>
                <p className="text-[11px] capitalize mt-0.5 font-medium" style={{ color: 'var(--accent)' }}>
                  {account?.plan || 'free'} plan
                </p>
              </div>

              <button
                type="button"
                onClick={() => void signOut()}
                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[12px] transition-colors hover:bg-[var(--bg-main)]"
                style={{ color: 'var(--text-secondary)' }}
              >
                <LogOut className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
                Sign out
              </button>
            </div>
          )}

          {collapsed ? (
            <button
              type="button"
              onClick={() => void signOut()}
              title="Sign out"
              className="w-full flex items-center justify-center px-3 py-2 rounded-lg transition-colors"
              style={{ color: 'var(--text-secondary)' }}
            >
              <LogOut className="w-4 h-4 shrink-0" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </aside>

      {/* Mobile Bottom Navigation Bar */}
      <div
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 border-t px-2 py-1.5 flex items-center justify-around aether-glass"
        style={{
          borderColor: 'var(--border-color)',
          paddingBottom: 'calc(0.375rem + env(safe-area-inset-bottom, 0px))',
        }}
      >
        {MOBILE_TABS.map((item) => {
          const active = isActive(pathname, item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className="flex flex-col items-center justify-center gap-0.5 px-2.5 py-1 rounded-lg text-[10px] font-medium transition-colors"
              style={{ color: active ? 'var(--accent)' : 'var(--text-muted)' }}
            >
              <Icon className="w-4 h-4" aria-hidden="true" />
              <span>{item.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className="flex flex-col items-center justify-center gap-0.5 px-2.5 py-1 rounded-lg text-[10px] font-medium transition-colors"
          style={{ color: mobileOpen ? 'var(--accent)' : 'var(--text-muted)' }}
          aria-label="Open navigation menu"
        >
          <Menu className="w-4 h-4" aria-hidden="true" />
          <span>More</span>
        </button>
      </div>

      {/* Mobile Slide-Over Drawer */}
      {mobileOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <div
            className="relative z-10 w-72 max-w-[85vw] h-full flex flex-col border-r p-4 overflow-y-auto space-y-5 shadow-2xl"
            style={{ borderColor: 'var(--border-color)', background: 'var(--bg-sidebar)' }}
          >
            <div className="flex items-center justify-between pb-3 border-b" style={{ borderColor: 'var(--border-color)' }}>
              <Link href="/" className="flex items-center gap-2">
                <Logo size="sm" />
                <span className="text-sm font-semibold">Aether Console</span>
              </Link>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="p-1.5 rounded-lg"
                style={{ color: 'var(--text-muted)' }}
                aria-label="Close navigation menu"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {section('Workspace', WORKSPACE_ITEMS, true)}
            {section('API & Telemetry', API_ITEMS, true)}
            {section('Account', PERSONAL_ITEMS, true)}

            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                if (typeof window !== 'undefined') {
                  window.dispatchEvent(new CustomEvent('aether:open-announcements'));
                }
              }}
              className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-[12.5px] font-medium border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
            >
              <div className="flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5 text-[var(--accent)]" />
                <span>What&apos;s Live</span>
              </div>
              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[var(--accent-subtle)] text-[var(--accent)]">
                Models
              </span>
            </button>

            <div className="pt-2 border-t flex flex-wrap gap-2 text-xs" style={{ borderColor: 'var(--border-color)' }}>
              <Link href="/models" className="px-2.5 py-1.5 rounded-lg border" style={{ borderColor: 'var(--border-color)', color: 'var(--text-secondary)' }}>
                Models
              </Link>
              <Link href="/rankings" className="px-2.5 py-1.5 rounded-lg border" style={{ borderColor: 'var(--border-color)', color: 'var(--text-secondary)' }}>
                Rankings
              </Link>
              <Link href="/status" className="px-2.5 py-1.5 rounded-lg border" style={{ borderColor: 'var(--border-color)', color: 'var(--text-secondary)' }}>
                Status
              </Link>
            </div>

            <div className="pt-2 border-t flex items-center justify-between gap-2" style={{ borderColor: 'var(--border-color)' }}>
              <div className="min-w-0">
                <p className="text-[11.5px] font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                  {account?.email || 'Developer'}
                </p>
                <p className="text-[10.5px] capitalize" style={{ color: 'var(--accent)' }}>
                  {account?.plan || 'free'} plan
                </p>
              </div>
              <button
                type="button"
                onClick={() => void signOut()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs"
                style={{ borderColor: 'var(--border-color)', color: 'var(--text-secondary)' }}
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                Sign out
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function sessionToken(): string {
  try {
    const key = Object.keys(localStorage).find(
      (k) => k.startsWith('sb-') && k.endsWith('-auth-token')
    );
    if (!key) return '';
    const raw = localStorage.getItem(key);
    if (!raw) return '';
    const parsed = JSON.parse(raw) as { access_token?: string };
    return parsed.access_token || '';
  } catch {
    return '';
  }
}
