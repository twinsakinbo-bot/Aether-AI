import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { resolveSession, Session } from '@/lib/auth/session';
import { verifyApiKey, VerifiedApiKey } from './keys';

/**
 * Authorisation for the gateway and the admin surface.
 *
 * Two separate identities reach this codebase and they must not be confused:
 *
 *  - A **dashboard user** arrives with a Supabase bearer token and is checked
 *    against the `User` table. Admin access comes from the `role` column, or
 *    from the `ADMIN_EMAILS` allowlist for the operator's first login.
 *
 *  - A **gateway client** arrives with a gateway API key. It is a machine
 *    credential, and it can only ever call the public gateway routes. It can
 *    never reach the admin surface, no matter what it puts in the body.
 *
 * A caller can never assert its own identity. Both paths are derived from the
 * request.
 */

/** Emails allowed to administer the instance, comma separated. */
function adminAllowlist(): string[] {
  return (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

/** True when the session's verified email is on the operator allowlist. */
export function isAdminSession(session: Session | null): boolean {
  if (!session || session.isGuest || !session.userId) return false;
  const email = (session.email || '').trim().toLowerCase();
  return Boolean(email && adminAllowlist().includes(email));
}

/**
 * Resolves the session and confirms it belongs to an admin.
 *
 * The role lives in the database, so a lookup is required. The allowlist is a
 * fallback for the operator's first sign-in, before they have been given the
 * role in the database — matched strictly against the verified token email.
 */
export async function requireAdmin(req: NextRequest): Promise<Session | null> {
  const session = await resolveSession(req);
  if (session.isGuest || !session.userId) return null;

  try {
    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      select: { role: true },
    });

    if (user?.role === 'ADMIN') return session;

    const verifiedEmail = (session.email || '').trim().toLowerCase();
    if (verifiedEmail && adminAllowlist().includes(verifiedEmail)) return session;
  } catch {
    // A database error must not grant access.
    return null;
  }

  return null;
}

/** True when the session's user is an admin. */
export async function checkIsAdmin(session: Session): Promise<boolean> {
  if (session.isGuest || !session.userId) return false;
  try {
    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      select: { role: true },
    });
    if (user?.role === 'ADMIN') return true;
    const verifiedEmail = (session.email || '').trim().toLowerCase();
    return Boolean(verifiedEmail && adminAllowlist().includes(verifiedEmail));
  } catch {
    return false;
  }
}

/**
 * Extracts a gateway API key from the request.
 *
 * The key may arrive as an `Authorization: Bearer` header or as
 * `x-api-key`, which is what the Anthropic-style clients send.
 */
export function extractApiKey(req: NextRequest): string | null {
  const authHeader = req.headers.get('authorization') || '';
  const bearer = authHeader.match(/^Bearer\s+(\S+)$/i);
  if (bearer) return bearer[1];

  const apiKeyHeader = req.headers.get('x-api-key')?.trim();
  if (apiKeyHeader) return apiKeyHeader;

  return null;
}

/** Resolves and verifies the gateway key on a request. */
export async function authenticateGatewayClient(req: NextRequest): Promise<VerifiedApiKey | null> {
  const candidate = extractApiKey(req);
  if (!candidate) return null;
  return verifyApiKey(candidate);
}
