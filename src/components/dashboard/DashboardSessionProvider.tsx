'use client';

import { createContext, useContext, useEffect, useMemo, useState, useCallback } from 'react';
import type { ReactNode } from 'react';
import { getSupabase, isSupabaseConfigured } from '@/lib/supabase/client';

/**
 * The signed-in session, shared by every dashboard client component.
 *
 * The Supabase session lives in local storage, so it can only be read in the
 * browser. One provider resolves it and hands the access token to the pages
 * that call `/api/keys` and `/api/usage`.
 *
 * It also mirrors the account into our own database. The auth server knows
 * who the user is, but the gateway's own tables need a row for the plan, the
 * role, and the usage history, and nothing else creates one.
 */

export type DashboardSession =
  | { status: 'loading' }
  | { status: 'signed-out' }
  | { status: 'ready'; token: string; email: string | null };

const DashboardSessionContext = createContext<DashboardSession>({ status: 'loading' });

export function DashboardSessionProvider({ children }: { children: ReactNode }) {
  // Starts as loading so the pages show a spinner rather than firing API
  // calls with no credential. It must never start as a usable session.
  const [session, setSession] = useState<DashboardSession>({ status: 'loading' });
  const [synced, setSynced] = useState(false);

  /**
   * Creates the account row on the server.
   *
   * The id comes from the verified token, so this cannot be pointed at
   * somebody else's account.
   */
  const sync = useCallback(async (token: string) => {
    try {
      await fetch('/api/auth/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({}),
      });
    } catch {
      // The row is created on the first authenticated request anyway, so a
      // failure here is not worth interrupting the user for.
    }
  }, []);

  /**
   * Checks that the server still accepts the token.
   *
   * A token the server rejects leaves the dashboard showing a wall of failed
   * requests with no explanation. Checking once and signing out on a 401 turns
   * that into the sign-in screen, which is what the situation actually calls
   * for.
   */
  const validate = useCallback(async (token: string) => {
    try {
      const res = await fetch('/api/me', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      if (res.status !== 401) return;

      const client = getSupabase();
      if (client) await client.auth.signOut();
      setSession({ status: 'signed-out' });
    } catch {
      // A network failure is not the server rejecting the token.
    }
  }, []);

  useEffect(() => {
    const client = isSupabaseConfigured ? getSupabase() : null;
    if (!client) {
      setSession({ status: 'signed-out' });
      return;
    }

    let active = true;

    const apply = (next: { access_token?: string; user?: { email?: string } | null } | null) => {
      if (!active) return;
      const token = next?.access_token;
      if (!token) {
        setSession({ status: 'signed-out' });
        setSynced(false);
        return;
      }
      setSession({ status: 'ready', token, email: next?.user?.email ?? null });
    };

    client.auth
      .getSession()
      .then(({ data }) => {
        apply(data.session);
      })
      .catch(() => {
        apply(null);
      });

    const { data: listener } = client.auth.onAuthStateChange((_event, next) => {
      apply(next);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  // Mirror the account once per session, and check the token is still good.
  useEffect(() => {
    if (session.status !== 'ready' || synced) return;
    setSynced(true);
    void sync(session.token);
    void validate(session.token);
  }, [session, synced, sync, validate]);

  const value = useMemo(() => session, [session]);

  return <DashboardSessionContext.Provider value={value}>{children}</DashboardSessionContext.Provider>;
}

export function useDashboardSession(): DashboardSession {
  return useContext(DashboardSessionContext);
}
