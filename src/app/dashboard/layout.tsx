import type { Metadata } from 'next';
import { AppShell } from '@/components/app/AppShell';
import { DashboardSessionProvider } from '@/components/dashboard/DashboardSessionProvider';
import { AuthGate } from '@/components/dashboard/AuthGate';
import { BuildGuard } from '@/components/gateway/BuildGuard';
import { ModelAnnouncementModal } from '@/components/dashboard/ModelAnnouncementModal';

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
 *
 * `fill` is off because a dashboard page scrolls with the window rather than
 * inside itself: only a page with a composer pinned to the bottom wants the
 * fixed-height layout.
 *
 * The shell stays synchronous on purpose. This layout wraps every account
 * page, so a database read here would add that read's latency to all of them.
 * The announcement modal fetches the catalogue from the browser instead.
 */
export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <DashboardSessionProvider>
      <BuildGuard />
      <ModelAnnouncementModal />
      <AppShell fill={false}>
        <div className="w-full max-w-6xl mx-auto px-4 sm:px-8 py-6 sm:py-8 pb-24 md:pb-10">
          <AuthGate>{children}</AuthGate>
        </div>
      </AppShell>
    </DashboardSessionProvider>
  );
}
