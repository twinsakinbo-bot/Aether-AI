import { cookies, headers } from 'next/headers';
import { NextRequest } from 'next/server';
import { cache } from 'react';
import { requireAdmin } from '@/lib/gateway/auth';
import { resolveSession } from '@/lib/auth/session';

/**
 * Server-side admin authentication.
 *
 * The admin API routes take a Supabase bearer token and check it against the
 * `ADMIN` role on the user row, with the `ADMIN_EMAILS` allowlist as a
 * fallback. This module runs the same check for the pages.
 *
 * A normal browser navigation does not carry an `Authorization` header, so the
 * token is read from the header first and from the cookie the browser mirrors
 * it into second. `AdminSessionSync` keeps that cookie current.
 */

export const ADMIN_TOKEN_COOKIE = 'aether_admin_token';

export type AdminState =
  | { kind: 'admin'; userId: string; email: string | null }
  | { kind: 'denied'; email: string | null }
  | { kind: 'anonymous' };

/** Extracts the token from an `Authorization: Bearer <token>` header. */
function readBearer(header: string | null): string {
  if (!header) return '';
  const match = header.match(/^Bearer\s+(\S+)$/i);
  return match ? match[1] : '';
}

function readCookieToken(raw: string | undefined): string {
  if (!raw) return '';
  try {
    return decodeURIComponent(raw).trim();
  } catch {
    return raw.trim();
  }
}

/**
 * Resolves who is asking.
 *
 * - `admin`     the caller passed the role check.
 * - `denied`    a token was supplied and it did not pass the check.
 * - `anonymous` no token at all, so the browser has to supply one.
 *
 * The result is cached for the render, so the layout and the page it wraps
 * share one check instead of two.
 */
export const resolveAdminState = cache(async (): Promise<AdminState> => {
  const [headerList, cookieStore] = await Promise.all([headers(), cookies()]);

  const headerToken = readBearer(headerList.get('authorization'));
  const cookieToken = readCookieToken(cookieStore.get(ADMIN_TOKEN_COOKIE)?.value);
  const token = headerToken || cookieToken;

  if (!token) return { kind: 'anonymous' };

  const req = new NextRequest('http://localhost/admin', {
    headers: { authorization: `Bearer ${token}` },
  });

  const session = await requireAdmin(req);
  if (!session) {
    // The token may still be valid for a signed-in account that is simply not
    // an admin. The session carries the email so the screen can name it.
    const fallback = await resolveSession(req);
    return { kind: 'denied', email: fallback.email };
  }

  return { kind: 'admin', userId: session.userId ?? '', email: session.email };
});
