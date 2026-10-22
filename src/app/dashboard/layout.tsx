import type { Metadata } from 'next';
import Link from 'next/link';
import { Logo } from '@/components/ui/Logo';
import { ThemeToggle } from '@/components/theme/ThemeToggle';
import { DashboardSessionProvider } from '@/components/dashboard/DashboardSessionProvider';
import { AuthGate } from '@/components/dashboard/AuthGate';
import { DashboardSidebar } from '@/components/dashboard/DashboardSidebar';
import { BuildGuard } from '@/components/gateway/BuildGuard';

export const metadata: Metadata = {
  title: 'Dashboard',
  robots: { index: false, follow: false },
};

/**
 * The dashboard shell.
 *
 * It is deliberately not the marketing header. Someone inside the dashboard
 * is working, so the chrome is a compact bar and a sidebar. The sidebar is
 * where the playground lives, along with the account pages and the links a
 * developer needs while building.
 */
export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="relative min-h-screen flex flex-col"
      style={{ background: 'var(--bg-main)', color: 'var(--text-primary)' }}
    >
      <div className="aether-glow absolute inset-0 overflow-hidden pointer-events-none" aria-hidden="true" />
      <div className="aether-grid absolute inset-0 opacity-40 pointer-events-none" aria-hidden="true" />

      <DashboardSessionProvider>
        <BuildGuard />
        <header
          className="relative z-10 border-b aether-glass sticky top-0"
          style={{ borderColor: 'var(--border-color)' }}
        >
          <div className="w-full max-w-6xl mx-auto px-5 sm:px-8 h-14 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Link href="/" className="shrink-0 rounded-lg" aria-label="Aether home">
                <Logo size="sm" />
              </Link>
              <span className="text-sm font-semibold tracking-tight">Dashboard</span>
              <span
                className="hidden sm:inline text-[10px] font-mono px-1.5 py-0.5 rounded border"
                style={{ color: 'var(--text-muted)', borderColor: 'var(--border-color)' }}
              >
                gateway
              </span>
            </div>

            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              <ThemeToggle />
            </div>
          </div>
        </header>

        <main className="relative z-10 flex-1 w-full max-w-6xl mx-auto px-5 sm:px-8 py-6 sm:py-8">
          <AuthGate>
            <div className="flex flex-col lg:flex-row gap-8 lg:gap-10">
              <DashboardSidebar />
              <div className="flex-1 min-w-0">
                {children}
              </div>
            </div>
          </AuthGate>
        </main>
      </DashboardSessionProvider>
    </div>
  );
}
