import type { Metadata } from 'next';
import Link from 'next/link';
import { ExternalLink } from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import { AdminNav } from '@/components/admin/AdminNav';
import { AdminSessionSync } from '@/components/admin/AdminSessionSync';
import { AdminDenied } from '@/components/admin/AdminDenied';
import { resolveAdminState } from './_lib/auth';
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Admin',
  robots: { index: false, follow: false },
};

/**
 * The admin shell.
 *
 * Only the site owner uses this area, so the layout checks the admin role on
 * every render before anything is shown. When the browser has not supplied a
 * token yet, `AdminSessionSync` reads the Supabase session, mirrors it into a
 * cookie, and refreshes the route so the server can run the check.
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const state = await resolveAdminState();

  if (state.kind === 'denied') {
    return (
      <div
        className="min-h-screen"
        style={{ background: 'var(--bg-main)', color: 'var(--text-primary)' }}
      >
        <AdminDenied email={state.email} />
        <AdminSessionSync />
      </div>
    );
  }

  const anonymous = state.kind === 'anonymous';

  return (
    <div
      className="relative min-h-screen flex flex-col"
      style={{ background: 'var(--bg-main)', color: 'var(--text-primary)' }}
    >
      <div className="aether-glow absolute inset-0 overflow-hidden pointer-events-none" aria-hidden="true" />
      <div className="aether-grid absolute inset-0 pointer-events-none" aria-hidden="true" />

      <header
        className="sticky top-0 z-30 h-14 px-4 sm:px-6 flex items-center justify-between border-b aether-glass"
        style={{ borderColor: 'var(--border-color)' }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <Link href="/" className="flex items-center gap-2.5 rounded-lg">
            <Logo size="sm" />
            <span className="text-sm font-semibold tracking-tight">Aether</span>
          </Link>
          <span
            className="text-[10px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded border"
            style={{ color: 'var(--accent)', borderColor: 'var(--border-color)' }}
          >
            admin
          </span>
        </div>

        <div className="flex items-center gap-3">
          {state.kind === 'admin' && state.email ? (
            <span
              className="hidden sm:inline text-[11px] font-mono truncate max-w-[220px]"
              style={{ color: 'var(--text-muted)' }}
            >
              {state.email}
            </span>
          ) : null}
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-[var(--accent-subtle)] lg:hidden"
            style={{ borderColor: 'var(--border-color)', color: 'var(--text-secondary)' }}
          >
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            View site
          </Link>
        </div>
      </header>

      <div className="relative z-10 flex-1 w-full max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-10">
        <div className="flex flex-col lg:flex-row gap-6 lg:gap-10">
          <aside className="lg:w-52 lg:shrink-0">
            <div className="lg:sticky lg:top-24">
              <AdminNav />
            </div>
          </aside>

          <main className="flex-1 min-w-0">
            {/*
              The page decides what to render. It checks the admin role before
              it reads anything, so no provider, model or usage data reaches an
              unauthenticated visitor.
            */}
            {children}
          </main>
        </div>
      </div>

      <AdminSessionSync requireSession={anonymous} />
    </div>
  );
}
