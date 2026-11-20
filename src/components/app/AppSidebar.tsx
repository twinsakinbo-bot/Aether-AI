'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  BookOpen,
  Boxes,
  Gift,
  KeyRound,
  Layers,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShieldCheck,
  Wallet,
  X,
} from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import { getSession, getSupabase, onClientSignOut, signOut } from '@/lib/supabase/client';

/**
 * The application sidebar.
 *
 * Workspace, API telemetry, and account routes stay aligned on a 4px grid:
 * 240px width, 36px row heights, 4px gaps, and sentence-case section headers.
 */

interface AccountInfo {
  email: string | null;
  name: string | null;
  role: string;
  plan: string;
  isAdmin: boolean;
}

let cachedSidebarAccount: AccountInfo | null = null;

onClientSignOut(() => {
  cachedSidebarAccount = null;
});

const WORKSPACE_ITEMS = [
  { label: 'Overview', href: '/dashboard', icon: LayoutDashboard },
  { label: 'Chat', href: '/chat', icon: MessageSquare },
  { label: 'Playground', href: '/playground', icon: Layers },
];

const API_ITEMS = [
  { label: 'API keys', href: '/dashboard/api-keys', icon: KeyRound },
  { label: 'Usage & logs', href: '/dashboard/usage', icon: Activity },
  { label: 'Wallet & billing', href: '/dashboard/wallet', icon: Wallet },
  { label: 'Rewards', href: '/dashboard/rewards', icon: Gift },
  { label: 'Models', href: '/models', icon: Boxes },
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
    let cancelled = false;

    const loadAccount = async (tokenOverride?: string | null) => {
      const token =
        tokenOverride !== undefined
          ? tokenOverride
          : (await getSession())?.access_token ?? null;
      if (cancelled) return;
      if (!token) {
        cachedSidebarAccount = null;
        setAccount(null);
        return;
      }

      try {
        const res = await fetch('/api/me', {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        if (cancelled) return;
        if (!res.ok) {
          if (res.status === 401) {
            cachedSidebarAccount = null;
            setAccount(null);
          }
          return;
        }
        const body = (await res.json()) as { data?: AccountInfo } | null;
        if (!cancelled && body?.data) {
          cachedSidebarAccount = body.data;
          setAccount(body.data);
        }
      } catch {
        // The sidebar works without it.
      }
    };

    void loadAccount();

    const client = getSupabase();
    const { data: sub } = client
      ? client.auth.onAuthStateChange((_event, nextSession) => {
          if (nextSession?.access_token) {
            void loadAccount(nextSession.access_token);
          } else {
            cachedSidebarAccount = null;
            setAccount(null);
          }
        })
      : { data: { subscription: null } };

    return () => {
      cancelled = true;
      sub?.subscription?.unsubscribe();
    };
  }, []);

  const handleSignOut = async () => {
    cachedSidebarAccount = null;
    setAccount(null);
    try {
      await signOut();
    } catch {
      // Proceed to login even if remote sign-out fails
    }
    if (typeof window !== 'undefined') {
      window.location.assign('/login');
    }
  };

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
        className={`h-9 flex items-center gap-2.5 rounded-lg text-[13.5px] font-medium transition-colors duration-150 ${
          isCollapsed ? 'justify-center px-0' : 'px-3'
        } ${active ? 'aether-row-active' : 'hover:bg-[var(--bg-surface)]'}`}
        style={{
          color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
          background: active ? 'var(--surface-raised)' : 'transparent',
          border: active ? '1px solid var(--border-color)' : '1px solid transparent',
        }}
      >
        <span className="w-4 flex items-center justify-center shrink-0">
          <Icon
            className="w-4 h-4"
            strokeWidth={1.5}
            style={{ color: active ? 'var(--text-primary)' : 'var(--text-muted)' }}
            aria-hidden="true"
          />
        </span>
        {isCollapsed ? null : <span className="truncate">{item.label}</span>}
      </Link>
    );
  };

  const section = (title: string, items: typeof WORKSPACE_ITEMS, forceExpanded = false, isFirst = false) => {
    const isCollapsed = collapsed && !forceExpanded;
    if (isCollapsed) {
      return (
        <div className="space-y-1">
          {!isFirst && <div className="h-px mx-2 my-3" style={{ background: 'var(--border-color)' }} aria-hidden="true" />}
          {items.map((item) => renderItem(item, isActive(pathname, item.href), false))}
        </div>
      );
    }
    return (
      <nav aria-label={title} className={isFirst ? '' : 'mt-6'}>
        <p
          className="text-xs font-medium px-3 mb-2"
          style={{ color: 'var(--text-muted)' }}
        >
          {title}
        </p>
        <div className="space-y-1">
          {items.map((item) => renderItem(item, isActive(pathname, item.href), forceExpanded))}
        </div>
      </nav>
    );
  };

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={`hidden md:flex shrink-0 flex-col border-r transition-[width] duration-150 ${
          collapsed ? 'w-14' : 'w-60'
        }`}
        style={{ borderColor: 'var(--border-color)', background: 'var(--bg-sidebar)' }}
        aria-label="Application"
      >
        <div
          className={`flex items-center h-14 border-b ${collapsed ? 'justify-center px-2' : 'px-4 gap-2'}`}
          style={{ borderColor: 'var(--border-color)' }}
        >
          {collapsed ? (
            <Link href="/" aria-label="Aether home" className="shrink-0">
              <Logo size="sm" />
            </Link>
          ) : (
            <Link href="/" className="flex items-center gap-2 min-w-0">
              <Logo size="sm" />
              <span className="text-[15px] font-medium tracking-[-0.01em]" style={{ color: 'var(--text-primary)' }}>
                Aether
              </span>
            </Link>
          )}

          <button
            type="button"
            onClick={toggle}
            className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors hover:bg-[var(--bg-surface)] ${
              collapsed ? '' : 'ml-auto'
            }`}
            style={{ color: 'var(--text-muted)' }}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!collapsed}
          >
            {collapsed ? (
              <PanelLeftOpen className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
            ) : (
              <PanelLeftClose className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
            )}
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-4 flex flex-col justify-between">
          <div>
            {section('Workspace', WORKSPACE_ITEMS, false, true)}
            {section('API & telemetry', API_ITEMS)}
            {section('Account', PERSONAL_ITEMS)}
          </div>

          <div className="pt-6">
            {collapsed ? (
              account ? (
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  title="Sign out"
                  aria-label="Sign out"
                  className="w-full h-9 flex items-center justify-center rounded-lg transition-colors hover:bg-[var(--bg-surface)]"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <LogOut className="w-4 h-4 shrink-0" strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
                </button>
              ) : (
                <Link
                  href="/login"
                  title="Sign in"
                  aria-label="Sign in"
                  className="w-full h-9 flex items-center justify-center rounded-lg transition-colors hover:bg-[var(--bg-surface)]"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <LogIn className="w-4 h-4 shrink-0" strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
                </Link>
              )
            ) : account ? (
              <div
                className="rounded-xl border p-3 space-y-2"
                style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
              >
                <div className="min-w-0">
                  <p
                    className="text-xs truncate font-medium"
                    style={{ color: 'var(--text-primary)' }}
                    title={account.email || undefined}
                  >
                    {account.email || account.name || 'Developer account'}
                  </p>
                  <p className="text-xs font-mono capitalize mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    {account.plan || 'free'} tier
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="w-full h-8 flex items-center gap-2 px-2 rounded-lg text-xs transition-colors hover:bg-[var(--surface-raised)]"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <LogOut className="w-4 h-4 shrink-0" strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
                  <span>Sign out</span>
                </button>
              </div>
            ) : (
              <div
                className="rounded-xl border p-3 space-y-2"
                style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
              >
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Sign in to manage keys and save chats.
                </p>
                <Link
                  href="/login"
                  className="w-full h-8 flex items-center gap-2 px-2 rounded-lg text-xs font-medium transition-colors hover:bg-[var(--surface-raised)]"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <LogIn className="w-4 h-4 shrink-0" strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
                  <span>Sign in</span>
                </Link>
              </div>
            )}
          </div>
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
              className="flex flex-col items-center justify-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors"
              style={{ color: active ? 'var(--text-primary)' : 'var(--text-muted)' }}
            >
              <Icon className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
              <span>{item.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className="flex flex-col items-center justify-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors"
          style={{ color: mobileOpen ? 'var(--text-primary)' : 'var(--text-muted)' }}
          aria-label="Open navigation menu"
        >
          <Menu className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
          <span>More</span>
        </button>
      </div>

      {/* Mobile Slide-Over Drawer */}
      {mobileOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/55 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <div
            className="relative z-10 w-64 max-w-[85vw] h-full flex flex-col border-r p-4 overflow-y-auto justify-between"
            style={{
              borderColor: 'var(--border-color)',
              background: 'var(--bg-sidebar)',
              boxShadow: '0 8px 24px rgba(0, 0, 0, 0.14)',
            }}
          >
            <div>
              <div className="flex items-center justify-between pb-3 mb-4 border-b" style={{ borderColor: 'var(--border-color)' }}>
                <Link href="/" className="flex items-center gap-2">
                  <Logo size="sm" />
                  <span className="text-[15px] font-medium">Aether</span>
                </Link>
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  className="w-8 h-8 rounded-lg flex items-center justify-center"
                  style={{ color: 'var(--text-muted)' }}
                  aria-label="Close navigation menu"
                >
                  <X className="w-4 h-4" strokeWidth={1.5} />
                </button>
              </div>

              {section('Workspace', WORKSPACE_ITEMS, true, true)}
              {section('API & telemetry', API_ITEMS, true)}
              {section('Account', PERSONAL_ITEMS, true)}
            </div>

            <div className="mt-6 pt-4 border-t flex items-center justify-between gap-2" style={{ borderColor: 'var(--border-color)' }}>
              {account ? (
                <>
                  <div className="min-w-0">
                    <p className="text-xs font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                      {account.email || account.name || 'Developer account'}
                    </p>
                    <p className="text-xs font-mono capitalize" style={{ color: 'var(--text-muted)' }}>
                      {account.plan || 'free'} tier
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    className="btn btn-sm"
                  >
                    <LogOut className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                    <span>Sign out</span>
                  </button>
                </>
              ) : (
                <Link href="/login" className="btn btn-sm w-full justify-center">
                  <LogIn className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                  <span>Sign in</span>
                </Link>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
