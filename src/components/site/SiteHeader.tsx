'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Menu, X } from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import { ThemeToggle } from '@/components/theme/ThemeToggle';
import { useLiveStatus } from '@/lib/gateway/useLiveStatus';

/**
 * Public marketing and catalog navigation header.
 *
 * Keeps chrome quiet over content: flat geometric mark, top-level routes, live
 * gateway status dot linking to /status, theme toggle, quiet sign-in link, and
 * one primary action.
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
    <header
      className="sticky top-0 z-30 h-14 px-5 sm:px-8 flex items-center border-b aether-glass"
      style={{ borderColor: 'var(--border-color)' }}
    >
      <div className="max-w-6xl w-full mx-auto flex items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <Link href="/" className="flex items-center gap-2 rounded-lg shrink-0">
            <Logo size="sm" />
            <span className="text-[15px] font-medium tracking-[-0.01em]" style={{ color: 'var(--text-primary)' }}>
              Aether
            </span>
          </Link>

          <Link
            href="/status"
            className="hidden lg:inline-flex items-center gap-1.5 text-xs font-mono transition-colors hover:text-[var(--text-primary)]"
            style={{ color: liveStatus.state === 'operational' ? 'var(--text-muted)' : statusColor }}
          >
            <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: statusColor }} aria-hidden="true" />
            <span>{statusLabel}</span>
          </Link>
        </div>

        <nav aria-label="Primary" className="hidden md:flex items-center gap-6 text-[13.5px]">
          {NAV.map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className="nav-link transition-colors"
                style={{
                  color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                  fontWeight: active ? 500 : 400,
                }}
                aria-current={active ? 'page' : undefined}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="hidden md:flex items-center gap-3 shrink-0">
          <ThemeToggle />
          {signedIn ? (
            <>
              <Link
                href="/dashboard"
                className="text-[13.5px] px-2 py-1.5 rounded-lg transition-colors hover:text-[var(--text-primary)]"
                style={{ color: 'var(--text-secondary)' }}
              >
                Dashboard
              </Link>
              <Link href="/dashboard/api-keys" className="btn btn-primary btn-sm">
                API keys
              </Link>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className="text-[13.5px] px-2 py-1.5 rounded-lg transition-colors hover:text-[var(--text-primary)]"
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

        <div className="flex md:hidden items-center gap-2">
          <ThemeToggle />
          <Link
            href={signedIn ? '/dashboard/api-keys' : '/login?mode=signup'}
            className="btn btn-primary btn-sm"
          >
            {signedIn ? 'API keys' : 'Start free'}
          </Link>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="w-8 h-8 rounded-lg flex items-center justify-center transition-colors hover:bg-[var(--surface-raised)]"
            style={{ color: 'var(--text-secondary)' }}
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
          >
            {open ? <X className="w-4 h-4" strokeWidth={1.5} /> : <Menu className="w-4 h-4" strokeWidth={1.5} />}
          </button>
        </div>
      </div>

      {open && (
        <div
          className="md:hidden absolute top-14 left-0 right-0 z-40 border-b p-4 flex flex-col gap-1"
          style={{
            borderColor: 'var(--border-color)',
            background: 'var(--bg-elevated)',
            boxShadow: '0 8px 24px rgba(0, 0, 0, 0.08)',
          }}
        >
          {NAV.map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className="h-10 px-3 rounded-lg flex items-center text-sm font-medium transition-colors"
                style={{
                  color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                  background: active ? 'var(--surface-raised)' : 'transparent',
                }}
              >
                {item.label}
              </Link>
            );
          })}

          <Link
            href="/status"
            className="h-10 px-3 rounded-lg flex items-center justify-between text-xs font-mono"
            style={{ color: liveStatus.state === 'operational' ? 'var(--text-muted)' : statusColor }}
          >
            <span className="inline-flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: statusColor }} />
              <span>Gateway status</span>
            </span>
            <span>{statusLabel}</span>
          </Link>

          <div className="h-px my-2" style={{ background: 'var(--border-color)' }} />

          {signedIn ? (
            <div className="flex flex-col gap-1">
              <Link
                href="/dashboard"
                className="h-10 px-3 rounded-lg flex items-center text-sm font-medium"
                style={{ color: 'var(--text-primary)' }}
              >
                Dashboard
              </Link>
              <Link
                href="/dashboard/api-keys"
                className="h-10 px-3 rounded-lg flex items-center text-sm"
                style={{ color: 'var(--text-secondary)' }}
              >
                API keys
              </Link>
            </div>
          ) : (
            <div className="flex items-center gap-2 pt-1">
              <Link
                href="/login"
                className="btn btn-md flex-1"
              >
                Sign in
              </Link>
              <Link
                href="/login?mode=signup"
                className="btn btn-primary btn-md flex-1"
              >
                Create account
              </Link>
            </div>
          )}
        </div>
      )}
    </header>
  );
}
