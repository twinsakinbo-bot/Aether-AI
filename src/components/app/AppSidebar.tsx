'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  BookOpen,
  CreditCard,
  Cpu,
  GitCompare,
  KeyRound,
  Layers,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Radio,
  ShieldCheck,
  Trophy,
  Wallet,
} from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import { signOut } from '@/lib/supabase/client';

/**
 * The application sidebar.
 *
 * The playground and the account pages are where somebody actually works, so
 * they get their own navigation rather than the marketing header. The
 * sections separate the pages a developer reaches for while building from the
 * pages they reach for when they want to know what they have been charged.
 *
 * It folds away when the work needs the width. The choice is remembered,
 * because a sidebar that resets on every navigation is a sidebar nobody
 * folds.
 *
 * Nothing here is decoration. Every entry is a page that exists.
 */

interface AccountInfo {
  email: string | null;
  name: string | null;
  role: string;
  plan: string;
  isAdmin: boolean;
}

const CHAT_ITEMS = [
  { label: 'Chat', href: '/chat', icon: MessageSquare },
  { label: 'Playground', href: '/playground', icon: Layers },
];

const GENERAL_ITEMS = [
  { label: 'Overview', href: '/dashboard', icon: LayoutDashboard },
  { label: 'API keys', href: '/dashboard/api-keys', icon: KeyRound },
  { label: 'Usage', href: '/dashboard/usage', icon: Activity },
  { label: 'Wallet & Rewards', href: '/dashboard/wallet', icon: Wallet },
  { label: 'Models', href: '/models', icon: Cpu },
  { label: 'Rankings', href: '/rankings', icon: Trophy },
  { label: 'Compare', href: '/compare', icon: GitCompare },
  { label: 'Status', href: '/status', icon: Radio },
  { label: 'Docs', href: '/docs', icon: BookOpen },
];

const PERSONAL_ITEMS = [
  { label: 'Billing', href: '/billing', icon: CreditCard },
  { label: 'Admin', href: '/admin', icon: ShieldCheck, adminOnly: true },
];

const STORAGE_KEY = 'aether.sidebar.collapsed';

function isActive(pathname: string, href: string): boolean {
  if (href === '/dashboard') return pathname === '/dashboard';
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppSidebar() {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [account, setAccount] = useState<AccountInfo | null>(null);

  // The choice is read on the client, because it belongs to the person and
  // not to the account.
  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(STORAGE_KEY) === '1');
    } catch {
      // A browser with no storage still gets a sidebar.
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    fetch('/api/me', { headers: { Authorization: `Bearer ${sessionToken()}` } })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { data?: AccountInfo } | null) => {
        if (!cancelled && body?.data) setAccount(body.data);
      })
      .catch(() => {
        // The sidebar works without it. The admin link just stays hidden.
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
    item: { label: string; href: string; icon: typeof Cpu; adminOnly?: boolean },
    active: boolean
  ) => {
    if (item.adminOnly && !account?.isAdmin) return null;

    const Icon = item.icon;
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={active ? 'page' : undefined}
        title={collapsed ? item.label : undefined}
        className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors ${
          collapsed ? 'justify-center px-0' : ''
        }`}
        style={{
          color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
          background: active ? 'var(--accent-subtle)' : 'transparent',
        }}
      >
        <Icon
          className="w-4 h-4 shrink-0"
          style={{ color: active ? 'var(--accent)' : 'var(--text-muted)' }}
          aria-hidden="true"
        />
        {collapsed ? null : <span className="truncate">{item.label}</span>}
      </Link>
    );
  };

  const section = (title: string, items: typeof CHAT_ITEMS) => {
    if (collapsed) {
      return (
        <div className="h-px mx-2 my-1" style={{ background: 'var(--border-color)' }} aria-hidden="true" />
      );
    }
    return (
      <nav className="space-y-0.5">
        <p
          className="text-[10px] font-mono uppercase tracking-wider px-3 mb-2"
          style={{ color: 'var(--text-muted)' }}
        >
          {title}
        </p>
        {items.map((item) => renderItem(item, isActive(pathname, item.href)))}
      </nav>
    );
  };

  return (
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
            <span className="text-sm font-semibold tracking-tight">Aether</span>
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

      <div className="flex-1 overflow-y-auto px-3 py-5 space-y-6">
        {section('Chat', CHAT_ITEMS)}
        {section('General', GENERAL_ITEMS)}
        {section('Personal', PERSONAL_ITEMS)}

        {collapsed ? null : (
          <div
            className="rounded-xl border p-3 space-y-2.5"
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
                className="text-[12px] truncate mt-0.5"
                style={{ color: 'var(--text-secondary)' }}
                title={account?.email || undefined}
              >
                {account?.email || 'Not signed in'}
              </p>
              <p className="text-[11px] capitalize mt-1" style={{ color: 'var(--text-muted)' }}>
                {account?.plan || 'free'} plan
              </p>
            </div>

            <button
              type="button"
              onClick={() => void signOut()}
              className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-[12px] transition-colors"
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
  );
}

/**
 * The account token, read from the auth client's storage.
 *
 * The sidebar needs to know who is signed in to decide whether to show the
 * admin link. Reading it from storage directly keeps the sidebar independent
 * of the dashboard's session provider, so it works on the playground too.
 */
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
