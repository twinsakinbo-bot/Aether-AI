'use client';

import { useDashboardSession } from './DashboardSessionProvider';

/** Shows which account the dashboard is signed in as. */
export function DashboardAccount() {
  const session = useDashboardSession();
  const email = session.status === 'ready' ? session.email : null;

  if (!email) return null;

  return (
    <span
      className="hidden sm:inline text-[11px] font-mono truncate max-w-[220px]"
      style={{ color: 'var(--text-muted)' }}
      title={email}
    >
      {email}
    </span>
  );
}
