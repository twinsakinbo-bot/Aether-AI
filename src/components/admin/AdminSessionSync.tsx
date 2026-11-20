'use client';

import React, { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { getSupabase } from '@/lib/supabase/client';
import { getAdminAccessToken } from './api';

/**
 * Keeps the server able to recognise the operator.
 *
 * The Supabase session lives in the browser, so a normal navigation never
 * carries an `Authorization` header and the server cannot tell who is asking.
 * This component reads the session the same way the rest of the app does,
 * mirrors the access token into a cookie the server can read, and refreshes
 * the route so the server can run its admin check.
 *
 * When there is no session at all, `requireSession` is set and the operator is
 * sent to the login page.
 */

export const ADMIN_TOKEN_COOKIE = 'aether_admin_token';

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

function writeCookie(name: string, value: string): void {
  if (typeof document === 'undefined') return;
  // The cookie mirrors the Supabase access token so /admin server components
  // can run the role check. Scoped strictly to /admin so it is not sent on
  // non-admin routes, and Secure in production.
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  // Clear any legacy root-scoped cookie first.
  document.cookie = `${name}=; path=/; max-age=0; SameSite=Lax`;
  document.cookie = `${name}=${encodeURIComponent(value)}; path=/admin; max-age=3600; SameSite=Lax${secure}`;
}

function clearCookie(name: string): void {
  if (typeof document === 'undefined') return;
  document.cookie = `${name}=; path=/admin; max-age=0; SameSite=Lax`;
  document.cookie = `${name}=; path=/; max-age=0; SameSite=Lax`;
}

export function AdminSessionSync({ requireSession = false }: { requireSession?: boolean }) {
  const router = useRouter();
  const lastToken = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const sync = async () => {
      const token = await getAdminAccessToken();
      if (cancelled) return;

      if (!token) {
        const hadCookie = Boolean(readCookie(ADMIN_TOKEN_COOKIE));
        clearCookie(ADMIN_TOKEN_COOKIE);
        lastToken.current = null;
        if (requireSession) {
          router.replace('/login?next=/admin');
        } else if (hadCookie) {
          router.refresh();
        }
        return;
      }

      if (lastToken.current === token) return;
      lastToken.current = token;

      if (readCookie(ADMIN_TOKEN_COOKIE) === token) return;

      writeCookie(ADMIN_TOKEN_COOKIE, token);
      router.refresh();
    };

    sync().catch(() => {
      // A failed session lookup leaves the page as it is. The admin API will
      // report the real problem on the next mutation.
    });

    const client = getSupabase();
    if (!client) return;

    const { data } = client.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        clearCookie(ADMIN_TOKEN_COOKIE);
        lastToken.current = null;
        router.refresh();
        return;
      }
      if (!session?.access_token) return;
      if (lastToken.current === session.access_token) return;
      lastToken.current = session.access_token;
      if (readCookie(ADMIN_TOKEN_COOKIE) === session.access_token) return;
      writeCookie(ADMIN_TOKEN_COOKIE, session.access_token);
      router.refresh();
    });

    return () => {
      cancelled = true;
      data.subscription.unsubscribe();
    };
  }, [requireSession, router]);

  return null;
}

/** Clears the mirrored token. Used when signing out of the admin area. */
export function forgetAdminToken(): void {
  clearCookie(ADMIN_TOKEN_COOKIE);
}
