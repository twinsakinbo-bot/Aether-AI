'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Menu, X, KeyRound, LayoutDashboard } from 'lucide-react';
import { Logo } from '@/components/ui/Logo';

/**
 * The marketing and application header.
 *
 * The navigation reflects what the product now is: a gateway. Models, docs,
 * pricing, and the playground are the public surface, and a signed-in user
 * gets a direct line to their keys and dashboard.
 */

const NAV = [
  { label: 'Models', href: '/models' },
  { label: 'Playground', href: '/playground' },
  { label: 'Docs', href: '/docs' },
  { label: 'Pricing', href: '/pricing' },
];

export function SiteHeader() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    // The Supabase session lives in local storage, so the header cannot know
    // about it during the server render. Checking on the client keeps the
    // markup identical for both states, which avoids a hydration mismatch.
    try {
      const key = Object.keys(localStorage).find((k) => k.startsWith('sb-') && k.endsWith('-auth-token'));
      setSignedIn(Boolean(key && localStorage.getItem(key)));
    } catch {
      setSignedIn(false);
    }
  }, [pathname]);

  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  return (
    <header className="sticky top-0 z-30 h-16 px-5 sm:px-8 flex items-center justify-between border-b border-[var(--border-color)] aether-glass">
      <Link href="/" className="flex items-center gap-2.5 rounded-lg">
        <Logo size="sm" />
        <span className="text-sm font-semibold tracking-tight">Aether</span>
        <span
          className="hidden sm:inline text-[10px] font-mono px-1.5 py-0.5 rounded border"
          style={{ color: 'var(--text-muted)', borderColor: 'var(--border-color)' }}
        >
          gateway
        </span>
      </Link>

      <nav aria-label="Primary" className="hidden md:flex items-center gap-6 text-sm">
        {NAV.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="transition-colors hover:opacity-70"
            style={{ color: isActive(item.href) ? 'var(--text-primary)' : 'var(--text-secondary)' }}
            aria-current={isActive(item.href) ? 'page' : undefined}
          >
            {item.label}
          </Link>
        ))}
      </nav>

      <div className="hidden md:flex items-center gap-3">
        {signedIn ? (
          <>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 text-sm transition-colors hover:opacity-70"
              style={{ color: 'var(--text-secondary)' }}
            >
              <LayoutDashboard className="w-4 h-4" aria-hidden="true" />
              Dashboard
            </Link>
            <Link
              href="/dashboard/api-keys"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border text-sm font-medium transition-all duration-200 hover:brightness-110"
              style={{ borderColor: 'var(--border-color)', color: 'var(--text-primary)' }}
            >
              <KeyRound className="w-4 h-4" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
              API keys
            </Link>
          </>
        ) : (
          <>
            <Link
              href="/login"
              className="text-sm transition-colors hover:opacity-70"
              style={{ color: 'var(--text-secondary)' }}
            >
              Sign in
            </Link>
            <Link
              href="/login?mode=signup"
              className="px-3.5 py-1.5 rounded-lg font-medium transition-all duration-200 hover:brightness-110"
              style={{
                background: 'var(--accent)',
                color: 'var(--accent-contrast)',
                boxShadow: '0 4px 14px -4px rgba(0, 102, 255, 0.6)',
              }}
            >
              Get started
            </Link>
          </>
        )}
      </div>

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="md:hidden p-2 -mr-2 rounded-lg"
        style={{ color: 'var(--text-secondary)' }}
        aria-label={open ? 'Close menu' : 'Open menu'}
        aria-expanded={open}
      >
        {open ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
      </button>

      {open && (
        <div
          className="md:hidden absolute top-16 left-0 right-0 border-b p-4 flex flex-col gap-1"
          style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
        >
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="px-3 py-2.5 rounded-lg text-sm"
              style={{ color: 'var(--text-secondary)' }}
            >
              {item.label}
            </Link>
          ))}
          <div className="h-px my-2" style={{ background: 'var(--border-color)' }} />
          {signedIn ? (
            <>
              <Link href="/dashboard" className="px-3 py-2.5 rounded-lg text-sm" style={{ color: 'var(--text-secondary)' }}>
                Dashboard
              </Link>
              <Link href="/dashboard/api-keys" className="px-3 py-2.5 rounded-lg text-sm" style={{ color: 'var(--text-secondary)' }}>
                API keys
              </Link>
            </>
          ) : (
            <>
              <Link href="/login" className="px-3 py-2.5 rounded-lg text-sm" style={{ color: 'var(--text-secondary)' }}>
                Sign in
              </Link>
              <Link href="/login?mode=signup" className="px-3 py-2.5 rounded-lg text-sm" style={{ color: 'var(--accent)' }}>
                Create account
              </Link>
            </>
          )}
        </div>
      )}
    </header>
  );
}
