'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Menu, X, KeyRound, LayoutDashboard } from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import { ThemeToggle } from '@/components/theme/ThemeToggle';
import { useLiveStatus } from '@/lib/gateway/useLiveStatus';

/**
 * The marketing and application header.
 *
 * The navigation reflects what the product now is: a gateway. Models, docs,
 * pricing, status, and rankings are the public surface, and a signed-in user
 * gets a direct line to their keys and dashboard.
 */

const NAV = [
  { label: 'Models', href: '/models' },
  { label: 'Rankings', href: '/rankings' },
  { label: 'Status', href: '/status' },
  { label: 'Docs', href: '/docs' },
  { label: 'Pricing', href: '/pricing' },
];

export function SiteHeader() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const liveStatus = useLiveStatus();

  const statusColor =
    liveStatus.state === 'down'
      ? 'var(--danger)'
      : liveStatus.state === 'degraded'
        ? 'var(--warning)'
        : 'var(--success)';
  const statusLabel =
    liveStatus.state === 'down'
      ? 'Interrupted'
      : liveStatus.state === 'degraded'
        ? 'Degraded'
        : 'Operational';

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    try {
      const key = Object.keys(localStorage).find((k) => k.startsWith('sb-') && k.endsWith('-auth-token'));
      setSignedIn(Boolean(key && localStorage.getItem(key)));
    } catch {
      setSignedIn(false);
    }
  }, [pathname]);

  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  return (
    <>
      {/* Top Announcement & Operational Strip */}
      <div
        className="relative z-30 border-b text-xs"
        style={{
          borderColor: 'var(--border-subtle)',
          background: 'var(--bg-surface)',
        }}
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-9 flex items-center justify-between gap-3">
          <Link
            href="/dashboard/rewards"
            className="inline-flex items-center gap-2 min-w-0 truncate transition-opacity hover:opacity-85"
            style={{ color: 'var(--text-secondary)' }}
          >
            <span
              className="shrink-0 text-[10px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded font-semibold"
              style={{
                background: 'var(--accent-subtle)',
                color: 'var(--accent)',
                border: '1px solid var(--border-strong)',
              }}
            >
              Free
            </span>
            <span className="sm:hidden truncate text-[11.5px]">
              Verify Telegram for <strong style={{ color: 'var(--text-primary)' }}>+50M free tokens</strong>
            </span>
            <span className="hidden sm:inline truncate text-[11.5px]">
              Telegram verification unlocks <strong style={{ color: 'var(--text-primary)' }}>+50M free tokens</strong> · $3 Flash Deal (+30M Pro tokens)
            </span>
            <span aria-hidden="true" className="text-[11px] shrink-0" style={{ color: 'var(--text-muted)' }}>
              →
            </span>
          </Link>

          <div className="hidden sm:flex items-center gap-4 shrink-0 text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
            <Link href="/status" className="inline-flex items-center gap-1.5 transition-colors hover:text-[var(--text-primary)]">
              <span className="w-1.5 h-1.5 rounded-full" style={{ background: statusColor }} />
              <span style={{ color: liveStatus.state === 'operational' ? undefined : statusColor }}>
                {statusLabel}
              </span>
            </Link>
            <span aria-hidden="true" style={{ color: 'var(--border-color)' }}>·</span>
            <Link href="/rankings" className="transition-colors hover:text-[var(--text-primary)]">
              Rankings
            </Link>
          </div>
        </div>
      </div>

      {/* Main Header */}
      <header className="sticky top-0 z-30 h-14 sm:h-16 px-4 sm:px-8 flex items-center justify-between border-b border-[var(--border-color)] aether-glass">
        <div className="max-w-6xl w-full mx-auto flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2.5 rounded-lg shrink-0">
            <Logo size="sm" />
            <span className="text-sm font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              Aether
            </span>
            <span
              className="hidden sm:inline text-[10px] font-mono px-1.5 py-0.5 rounded border"
              style={{ color: 'var(--text-muted)', borderColor: 'var(--border-color)' }}
            >
              gateway
            </span>
          </Link>

          <nav aria-label="Primary" className="hidden md:flex items-center gap-6 text-[13px]">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="nav-link transition-colors"
                style={{
                  color: isActive(item.href) ? 'var(--accent)' : 'var(--text-secondary)',
                  fontWeight: isActive(item.href) ? 600 : 400,
                }}
                aria-current={isActive(item.href) ? 'page' : undefined}
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="hidden md:flex items-center gap-2 shrink-0">
            <ThemeToggle />
            {signedIn ? (
              <>
                <Link
                  href="/dashboard"
                  className="inline-flex items-center gap-1.5 text-[13px] px-2.5 py-1.5 rounded-lg transition-colors hover:bg-[var(--accent-subtle)]"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <LayoutDashboard className="w-3.5 h-3.5" aria-hidden="true" />
                  Dashboard
                </Link>
                <Link href="/dashboard/api-keys" className="btn btn-primary btn-sm">
                  <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                  API keys
                </Link>
              </>
            ) : (
              <>
                <Link
                  href="/login"
                  className="text-[13px] px-2.5 py-1.5 rounded-lg transition-colors hover:bg-[var(--surface-raised)]"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Sign in
                </Link>
                <Link href="/login?mode=signup" className="btn btn-primary btn-sm">
                  Get started
                </Link>
              </>
            )}
          </div>

          <div className="flex md:hidden items-center gap-1.5">
            <ThemeToggle />
            <Link
              href={signedIn ? '/dashboard' : '/login?mode=signup'}
              className="btn btn-primary btn-sm text-xs px-3 py-1.5"
            >
              {signedIn ? 'Console' : 'Start free'}
            </Link>
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              className="p-2 -mr-1 rounded-lg"
              style={{ color: 'var(--text-secondary)' }}
              aria-label={open ? 'Close menu' : 'Open menu'}
              aria-expanded={open}
            >
              {open ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {open && (
          <div
            className="md:hidden absolute top-14 sm:top-16 left-0 right-0 z-40 border-b p-4 flex flex-col gap-1 shadow-xl"
            style={{ borderColor: 'var(--border-color)', background: 'var(--bg-elevated)' }}
          >
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="px-3 py-2.5 rounded-lg text-sm font-medium transition-colors"
                style={{
                  color: isActive(item.href) ? 'var(--accent)' : 'var(--text-secondary)',
                  background: isActive(item.href) ? 'var(--accent-subtle)' : 'transparent',
                }}
              >
                {item.label}
              </Link>
            ))}
            <div className="grid grid-cols-2 gap-1.5 pt-1">
              <Link
                href="/rankings"
                className="px-3 py-2 rounded-lg text-xs font-mono"
                style={{ color: 'var(--text-muted)', background: 'var(--surface-raised)' }}
              >
                Rankings →
              </Link>
              <Link
                href="/status"
                className="px-3 py-2 rounded-lg text-xs font-mono inline-flex items-center justify-between gap-2"
                style={{ color: liveStatus.state === 'operational' ? 'var(--text-muted)' : statusColor, background: 'var(--surface-raised)' }}
              >
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: statusColor }} />
                  {statusLabel}
                </span>
                <span>→</span>
              </Link>
            </div>
            <div className="h-px my-2" style={{ background: 'var(--border-color)' }} />
            {signedIn ? (
              <div className="flex flex-col gap-1">
                <Link href="/dashboard" className="px-3 py-2.5 rounded-lg text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                  Dashboard
                </Link>
                <Link href="/dashboard/rewards" className="px-3 py-2.5 rounded-lg text-sm font-medium" style={{ color: 'var(--accent)' }}>
                  Free Rewards (+50M Bonus)
                </Link>
                <Link href="/dashboard/api-keys" className="px-3 py-2.5 rounded-lg text-sm" style={{ color: 'var(--text-secondary)' }}>
                  API keys
                </Link>
              </div>
            ) : (
              <div className="flex items-center gap-2 pt-1">
                <Link
                  href="/login"
                  className="flex-1 text-center py-2.5 rounded-lg text-sm border"
                  style={{ color: 'var(--text-primary)', borderColor: 'var(--border-color)' }}
                >
                  Sign in
                </Link>
                <Link
                  href="/login?mode=signup"
                  className="flex-1 text-center py-2.5 rounded-lg text-sm font-semibold"
                  style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                >
                  Create account
                </Link>
              </div>
            )}
          </div>
        )}
      </header>
    </>
  );
}
