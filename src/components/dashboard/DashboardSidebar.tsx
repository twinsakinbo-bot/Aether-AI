'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  ArrowUpRight,
  BookOpen,
  Cpu,
  KeyRound,
  LayoutDashboard,
  Layers,
  LogOut,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import { useDashboardSession } from './DashboardSessionProvider';
import { signOut } from '@/lib/supabase/client';

/**
 * The dashboard sidebar.
 *
 * The dashboard is where the work happens, so it has its own navigation
 * rather than borrowing the marketing header. It groups the account pages
 * separately from the pages a developer needs while building, and it keeps
 * the playground here instead of in the site header, because the playground
 * only makes sense to somebody who already has an account.
 */

interface AccountInfo {
  email: string | null;
  name: string | null;
  role: string;
  plan: string;
  isAdmin: boolean;
}

const ACCOUNT_ITEMS = [
  { label: 'Overview', href: '/dashboard', icon: LayoutDashboard },
  { label: 'API keys', href: '/dashboard/api-keys', icon: KeyRound },
  { label: 'Usage', href: '/dashboard/usage', icon: Activity },
];

const BUILD_ITEMS = [
  { label: 'Playground', href: '/playground', icon: Layers },
  { label: 'Models', href: '/models', icon: Cpu },
  { label: 'Docs', href: '/docs', icon: BookOpen },
];

function isActive(pathname: string, href: string): boolean {
  if (href === '/dashboard') return pathname === '/dashboard';
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function DashboardSidebar() {
  const pathname = usePathname();
  const session = useDashboardSession();
  const [account, setAccount] = useState<AccountInfo | null>(null);

  const token = session.status === 'ready' ? session.token : null;

  useEffect(() => {
    if (!token) return;
    let cancelled = false;

    fetch('/api/me', { headers: { Authorization: `Bearer ${token}` } })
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
  }, [token]);

  const email = account?.email ?? (session.status === 'ready' ? session.email : null);
  const plan = account?.plan ?? 'free';

  const renderItem = (
    item: { label: string; href: string; icon: typeof Cpu },
    active: boolean
  ) => {
    const Icon = item.icon;
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={active ? 'page' : undefined}
        className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors"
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
        <span className="truncate">{item.label}</span>
      </Link>
    );
  };

  return (
    <aside
      className="lg:w-56 lg:shrink-0"
      aria-label="Dashboard"
    >
      <div className="lg:sticky lg:top-20 space-y-6">
        {/* Account section */}
        <nav className="space-y-0.5">
          <p
            className="text-[10px] font-mono uppercase tracking-wider px-3 mb-2"
            style={{ color: 'var(--text-muted)' }}
          >
            Account
          </p>
          {ACCOUNT_ITEMS.map((item) => renderItem(item, isActive(pathname, item.href)))}
        </nav>

        {/* Build section */}
        <nav className="space-y-0.5">
          <p
            className="text-[10px] font-mono uppercase tracking-wider px-3 mb-2"
            style={{ color: 'var(--text-muted)' }}
          >
            Build
          </p>
          {BUILD_ITEMS.map((item) => renderItem(item, isActive(pathname, item.href)))}
        </nav>

        {/* Account footer */}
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
              title={email || undefined}
            >
              {email || 'Not signed in'}
            </p>
            <p className="text-[11px] capitalize mt-1" style={{ color: 'var(--text-muted)' }}>
              {plan} plan
            </p>
          </div>

          <div className="space-y-0.5 pt-1">
            <Link
              href="/billing"
              className="flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-[12px] transition-colors"
              style={{ color: 'var(--text-secondary)' }}
            >
              <Settings className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
              Billing
            </Link>

            {account?.isAdmin && (
              <Link
                href="/admin"
                className="flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-[12px] transition-colors"
                style={{ color: 'var(--text-secondary)' }}
              >
                <ShieldCheck className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
                Admin
              </Link>
            )}

            <Link
              href="/"
              className="flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-[12px] transition-colors"
              style={{ color: 'var(--text-secondary)' }}
            >
              <ArrowUpRight className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
              Back to the site
            </Link>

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
        </div>
      </div>
    </aside>
  );
}
