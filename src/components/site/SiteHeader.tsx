'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Menu, X, KeyRound, LayoutDashboard, Home, ArrowUpRight } from 'lucide-react';
import { Logo } from '@/components/ui/Logo';

/**
 * The marketing and application header + Selora-style floating dock.
 *
 * The navigation reflects what the product now is: a gateway. Models, docs,
 * pricing, and the playground are the public surface, and a signed-in user
 * gets a direct line to their keys and dashboard.
 */

const NAV = [
  { label: 'Models', href: '/models' },
  { label: 'Features', href: '/features' },
  { label: 'Docs', href: '/docs' },
  { label: 'Pricing', href: '/pricing' },
  { label: 'Security', href: '/security' },
];

export function SiteHeader() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [signedIn, setSignedIn] = useState(false);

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
      {/* Selora-style Top Announcement & Operational Strip */}
      <div
        className="relative z-30 border-b text-xs"
        style={{
          borderColor: 'var(--border-subtle)',
          background: 'rgba(14, 14, 18, 0.75)',
        }}
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-9 flex items-center justify-between gap-3">
          <Link
            href="/dashboard/wallet"
            className="inline-flex items-center gap-2 min-w-0 truncate transition-opacity hover:opacity-85"
            style={{ color: 'var(--text-secondary)' }}
          >
            <span
              className="shrink-0 text-[10px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded font-semibold"
              style={{
                background: 'rgba(66, 207, 140, 0.14)',
                color: '#42cf8c',
                border: '1px solid rgba(66, 207, 140, 0.28)',
              }}
            >
              New
            </span>
            <span className="truncate text-[11.5px]">
              Telegram verification unlocks <strong style={{ color: 'var(--text-primary)' }}>+50M free tokens</strong> · $3 Flash Deal (+30M Pro tokens)
            </span>
            <span aria-hidden="true" className="hidden sm:inline text-[11px]" style={{ color: 'var(--text-muted)' }}>
              →
            </span>
          </Link>

          <div className="hidden sm:flex items-center gap-4 shrink-0 text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
            <Link href="/status" className="inline-flex items-center gap-1.5 transition-colors hover:text-[var(--text-primary)]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#42cf8c]" />
              <span>Operational</span>
            </Link>
            <span aria-hidden="true" style={{ color: 'var(--border-strong)' }}>·</span>
            <Link href="/rankings" className="transition-colors hover:text-[var(--text-primary)]">
              Rankings
            </Link>
            <span aria-hidden="true" style={{ color: 'var(--border-strong)' }}>·</span>
            <Link href="/compare" className="transition-colors hover:text-[var(--text-primary)]">
              Compare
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
                  color: isActive(item.href) ? 'var(--text-primary)' : 'var(--text-secondary)',
                  fontWeight: isActive(item.href) ? 500 : 400,
                }}
                aria-current={isActive(item.href) ? 'page' : undefined}
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="hidden md:flex items-center gap-2.5 shrink-0">
            {signedIn ? (
              <>
                <Link
                  href="/dashboard"
                  className="inline-flex items-center gap-1.5 text-[13px] px-2.5 py-1.5 rounded-lg transition-colors hover:opacity-80"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <LayoutDashboard className="w-3.5 h-3.5" aria-hidden="true" />
                  Dashboard
                </Link>
                <Link href="/dashboard/api-keys" className="btn btn-ghost btn-sm">
                  <KeyRound className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
                  API keys
                </Link>
              </>
            ) : (
              <>
                <Link
                  href="/login"
                  className="text-[13px] px-2.5 py-1.5 transition-colors hover:opacity-80"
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
            className="md:hidden absolute top-14 left-0 right-0 border-b p-4 flex flex-col gap-1 shadow-2xl"
            style={{ borderColor: 'var(--border-color)', background: '#0e0e12' }}
          >
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="px-3 py-2.5 rounded-lg text-sm font-medium"
                style={{
                  color: isActive(item.href) ? 'var(--text-primary)' : 'var(--text-secondary)',
                  background: isActive(item.href) ? 'rgba(255,255,255,0.05)' : 'transparent',
                }}
              >
                {item.label}
              </Link>
            ))}
            <div className="grid grid-cols-2 gap-1.5 pt-1">
              <Link
                href="/rankings"
                className="px-3 py-2 rounded-lg text-xs font-mono"
                style={{ color: 'var(--text-muted)', background: 'rgba(255,255,255,0.03)' }}
              >
                Rankings →
              </Link>
              <Link
                href="/compare"
                className="px-3 py-2 rounded-lg text-xs font-mono"
                style={{ color: 'var(--text-muted)', background: 'rgba(255,255,255,0.03)' }}
              >
                Compare →
              </Link>
            </div>
            <div className="h-px my-2" style={{ background: 'var(--border-color)' }} />
            {signedIn ? (
              <div className="flex flex-col gap-1">
                <Link href="/dashboard" className="px-3 py-2.5 rounded-lg text-sm" style={{ color: 'var(--text-primary)' }}>
                  Dashboard
                </Link>
                <Link href="/dashboard/wallet" className="px-3 py-2.5 rounded-lg text-sm" style={{ color: '#42cf8c' }}>
                  Wallet & +50M Bonus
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
                  className="flex-1 text-center py-2.5 rounded-lg text-sm font-medium"
                  style={{ background: '#f2f5fa', color: '#070709' }}
                >
                  Create account
                </Link>
              </div>
            )}
          </div>
        )}
      </header>

      {/* Selora-style Floating Bottom Navigation Pill Dock */}
      <div
        className="fixed bottom-3.5 sm:bottom-5 left-1/2 -translate-x-1/2 z-40 pointer-events-none px-2 w-full max-w-fit"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        <nav
          aria-label="Quick dock"
          className="pointer-events-auto flex items-center gap-0.5 sm:gap-1 p-1.5 rounded-full border shadow-2xl overflow-x-auto max-w-[96vw]"
          style={{
            background: 'rgba(14, 14, 18, 0.92)',
            borderColor: 'rgba(255, 255, 255, 0.12)',
            boxShadow: '0 20px 50px rgba(0, 0, 0, 0.75), 0 0 0 1px rgba(255, 255, 255, 0.04)',
          }}
        >
          <Link
            href="/"
            aria-label="Home"
            className="flex items-center justify-center w-8 h-8 rounded-full transition-colors shrink-0"
            style={{
              background: pathname === '/' ? 'rgba(255, 255, 255, 0.1)' : 'transparent',
              color: pathname === '/' ? '#f2f5fa' : 'var(--text-secondary)',
            }}
          >
            <Home className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>

          <span className="w-px h-4 mx-0.5 shrink-0" style={{ background: 'rgba(255, 255, 255, 0.09)' }} />

          {[
            { label: 'Models', href: '/models' },
            { label: 'Features', href: '/features' },
            { label: 'Pricing', href: '/pricing' },
            { label: 'Docs', href: '/docs' },
          ].map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className="px-2.5 sm:px-3 py-1.5 rounded-full text-[11.5px] sm:text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                style={{
                  background: active ? 'rgba(255, 255, 255, 0.1)' : 'transparent',
                  color: active ? '#f2f5fa' : 'var(--text-secondary)',
                }}
              >
                {item.label}
              </Link>
            );
          })}

          <span className="w-px h-4 mx-0.5 shrink-0" style={{ background: 'rgba(255, 255, 255, 0.09)' }} />

          <Link
            href={signedIn ? '/dashboard' : '/login?mode=signup'}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[11.5px] sm:text-xs font-semibold transition-transform active:scale-95 whitespace-nowrap shrink-0"
            style={{
              background: '#f2f5fa',
              color: '#070709',
            }}
          >
            <span>{signedIn ? 'Console' : 'Start free'}</span>
            <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
          </Link>
        </nav>
      </div>
    </>
  );
}
