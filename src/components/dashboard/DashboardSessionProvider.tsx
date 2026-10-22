'use client';

import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { getSupabase, isSupabaseConfigured } from '@/lib/supabase/client';

/**
 * The signed-in session, shared by every dashboard client component.
 *
 * The Supabase session lives in local storage, so it can only be read in the
 * browser. One provider resolves it and hands the access token to the pages
 * that call `/api/keys` and `/api/usage`.
 */

export type DashboardSession =
  | { status: 'loading' }
  | { status: 'signed-out' }
  | { status: 'ready'; token: string; email: string | null };

const DashboardSessionContext = createContext<DashboardSession>({ status: 'loading' });

export function DashboardSessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<DashboardSession>({ status: 'loading' });

  useEffect(() => {
    const client = isSupabaseConfigured ? getSupabase() : null;
    if (!client) {
      setSession({ status: 'signed-out' });
      return;
    }

    let active = true;

    const apply = (token: string | undefined, email: string | null | undefined) => {
      if (!active) return;
      setSession(token ? { status: 'ready', token, email: email ?? null } : { status: 'signed-out' });
    };

    client.auth
      .getSession()
      .then(({ data }) => {
        apply(data.session?.access_token, data.session?.user?.email);
      })
      .catch(() => {
        apply(undefined, null);
      });

    const { data: listener } = client.auth.onAuthStateChange((_event, next) => {
      apply(next?.access_token, next?.user?.email);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const value = useMemo(() => session, [session]);

  return <DashboardSessionContext.Provider value={value}>{children}</DashboardSessionContext.Provider>;
}

export function useDashboardSession(): DashboardSession {
  return useContext(DashboardSessionContext);
}
