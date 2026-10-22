'use client';

import { getSupabase } from '@/lib/supabase/client';

/**
 * Client-side access to the admin API.
 *
 * The admin routes require a Supabase bearer token. The session lives in the
 * browser (Supabase persists it in local storage), so the token is read with
 * `getSupabase().auth.getSession()` and sent as `Authorization: Bearer <token>`,
 * the same way the rest of the app talks to its own routes.
 */

export type AdminResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; status: number };

/** The current Supabase access token, or null when nobody is signed in. */
export async function getAdminAccessToken(): Promise<string | null> {
  try {
    const client = getSupabase();
    if (!client) return null;
    const { data } = await client.auth.getSession();
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}

/** Pulls an error message out of an API response body. */
function readError(payload: unknown, fallback: string): string {
  if (payload && typeof payload === 'object' && 'error' in payload) {
    const value = (payload as { error?: unknown }).error;
    if (typeof value === 'string' && value.trim()) return value;
  }
  return fallback;
}

/**
 * Calls an admin route with the signed-in admin's bearer token.
 *
 * Every failure is turned into a message that can be shown to the operator, so
 * a mutation never fails silently.
 */
export async function adminRequest<T>(path: string, init: RequestInit = {}): Promise<AdminResult<T>> {
  const token = await getAdminAccessToken();

  const headers = new Headers(init.headers);
  headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);

  let res: Response;
  try {
    res = await fetch(path, { ...init, headers, cache: 'no-store' });
  } catch {
    return {
      ok: false,
      error: 'The request did not go through. Check your connection and try again.',
      status: 0,
    };
  }

  let payload: unknown = null;
  try {
    payload = await res.json();
  } catch {
    payload = null;
  }

  if (!res.ok) {
    const fallback =
      res.status === 403
        ? 'Admin access required. Sign in with an admin account.'
        : res.status === 401
          ? 'Your session expired. Sign in again to continue.'
          : `The request failed with status ${res.status}.`;
    return { ok: false, error: readError(payload, fallback), status: res.status };
  }

  if (payload && typeof payload === 'object' && 'data' in payload) {
    return { ok: true, data: (payload as { data: T }).data };
  }

  return { ok: true, data: payload as T };
}
