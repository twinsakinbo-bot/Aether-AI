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
 *
 * The subtlety is the initial load. The auth client emits an
 * `INITIAL_SESSION` event as soon as it is subscribed, and that event
 * carries a null session until local storage has been read. Treating that
 * null as "signed out" bounced a signed-in user straight back to the login
 * page, which is why the state stays `loading` until the first
 * `getSession()` has actually resolved.
 */

export type DashboardSession =
  | { status: 'loading' }
  | { status: 'signed-out' }
  | { status: 'ready'; token: string; email: string | null; name?: string | null };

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
  const sync = useCallback(async (token: string, email?: string | null, name?: string | null) => {
    try {
      await fetch('/api/auth/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          ...(email ? { email } : {}),
          ...(name ? { name } : {}),
        }),
      });
    } catch {
      // The row is created on the first authenticated request anyway, so a
      // failure here is not worth interrupting the user for.
    }
  }, []);

  /**
   * Checks that the server accepts the token, and does nothing else.
   *
   * This must not refresh and must not sign out. Signing in replaces the
   * refresh token and invalidates the old one, so a tab that was open across
   * the sign-in holds a refresh token that no longer works. Refreshing with it
   * fails, and the auth client responds to a failed refresh by signing the
   * user out, which clears the session the fresh sign-in had just written.
   * That is how signing in appeared to sign you out.
   *
   * The auth client owns the token's lifecycle. It refreshes a token that has
   * expired, and it signs out when a refresh genuinely fails. This probe only
   * reports.
   */
  const validate = useCallback(async (token: string) => {
    try {
      await fetch('/api/me', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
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

    // A session that carries a token is a session. A session without one is
    // only "signed out" once the first read has finished, because the auth
    // client reports a null session before local storage has been read.
    const extractName = (user?: { email?: string; user_metadata?: Record<string, unknown> } | null): string | null => {
      const meta = user?.user_metadata || {};
      if (typeof meta.full_name === 'string' && meta.full_name.trim()) return meta.full_name.trim();
      if (typeof meta.name === 'string' && meta.name.trim()) return meta.name.trim();
      if (typeof meta.user_name === 'string' && meta.user_name.trim()) return meta.user_name.trim();
      if (user?.email) return user.email.split('@')[0];
      return null;
    };

    const apply = (next: { access_token?: string; user?: { email?: string; user_metadata?: Record<string, unknown> } | null } | null) => {
      if (!active) return;
      const token = next?.access_token;
      if (!token) return;

      setSession({
        status: 'ready',
        token,
        email: next?.user?.email ?? null,
        name: extractName(next?.user),
      });
    };

    // The first read decides whether there is a session at all.
    client.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        const token = data.session?.access_token;
        if (token) {
          setSession({
            status: 'ready',
            token,
            email: data.session?.user?.email ?? null,
            name: extractName(data.session?.user as never),
          });
        } else {
          setSession({ status: 'signed-out' });
        }
      })
      .catch(() => {
        if (active) setSession({ status: 'signed-out' });
      });

    const { data: listener } = client.auth.onAuthStateChange((event, next) => {
      if (!active) return;

      if (event === 'SIGNED_OUT') {
        setSession({ status: 'signed-out' });
        setSynced(false);
        return;
      }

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
    void sync(session.token, session.email, session.name);
    void validate(session.token);
  }, [session, synced, sync, validate]);

  const value = useMemo(() => session, [session]);

  return <DashboardSessionContext.Provider value={value}>{children}</DashboardSessionContext.Provider>;
}

export function useDashboardSession(): DashboardSession {
  return useContext(DashboardSessionContext);
}
