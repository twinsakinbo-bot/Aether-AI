'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { useDashboardSession } from './DashboardSessionProvider';

/**
 * Sends anyone without a session to the sign-in page.
 *
 * The dashboard API routes answer 401 for guests, so there is nothing to show
 * until a Supabase session exists.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const session = useDashboardSession();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (session.status !== 'signed-out') return;
    const search = typeof window !== 'undefined' ? window.location.search : '';
    const next = pathname && pathname.startsWith('/dashboard') ? `${pathname}${search}` : '/dashboard';
    router.replace(`/login?next=${encodeURIComponent(next)}`);
  }, [session.status, router, pathname]);

  if (session.status === 'loading') {
    return (
      <div
        className="flex items-center justify-center gap-2 py-24 text-sm"
        style={{ color: 'var(--text-muted)' }}
        role="status"
      >
        <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.5} aria-hidden="true" />
        Checking your session
      </div>
    );
  }

  if (session.status === 'signed-out') {
    return (
      <div className="flex items-center justify-center py-24 text-sm" style={{ color: 'var(--text-muted)' }}>
        Redirecting to sign in
      </div>
    );
  }

  return <>{children}</>;
}
