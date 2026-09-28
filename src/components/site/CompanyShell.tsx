import Link from 'next/link';
import { Logo } from '@/components/ui/Logo';
import { SiteFooter } from '@/components/site/SiteFooter';

export function CompanyShell({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="relative min-h-screen flex flex-col"
      style={{ background: 'var(--bg-main)', color: 'var(--text-primary)' }}
    >
      <div className="aether-glow absolute inset-0 overflow-hidden pointer-events-none" aria-hidden="true" />

      <header className="relative z-10 h-16 px-6 flex items-center justify-between border-b border-[var(--border-color)] aether-glass">
        <Link href="/" className="flex items-center gap-2.5 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2">
          <Logo size="sm" />
          <span className="text-sm font-semibold tracking-tight">Aether</span>
        </Link>
        <nav className="flex items-center gap-4 text-sm">
          <Link href="/pricing" className="transition-colors" style={{ color: 'var(--text-secondary)' }}>
            Pricing
          </Link>
          <Link href="/chat" className="transition-colors" style={{ color: 'var(--text-secondary)' }}>
            Open app
          </Link>
          <Link
            href="/login"
            className="px-3.5 py-1.5 rounded-lg font-medium transition-all duration-200"
            style={{
              background: 'var(--accent)',
              color: 'var(--accent-contrast)',
              boxShadow: '0 4px 14px -4px rgba(0, 102, 255, 0.6)',
            }}
          >
            Sign in
          </Link>
        </nav>
      </header>

      <main className="relative z-10 flex-1 w-full max-w-2xl mx-auto px-6 py-14">{children}</main>

      <SiteFooter />
    </div>
  );
}
