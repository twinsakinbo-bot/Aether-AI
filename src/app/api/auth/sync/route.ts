import { NextRequest, NextResponse } from 'next/server';
import { upsertUser } from '@/lib/auth/server-user';
import { resolveSession } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Mirrors the signed-in user's profile into our own database.
 *
 * The id is taken from the verified session, never from the body. Trusting the
 * body meant anyone could POST any `id` and overwrite that account's email and
 * display name. `plan` is never written here — it is owned by billing.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await resolveSession(req);

    if (session.isGuest || !session.userId) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }

    const rawBody: unknown = await req.json().catch(() => ({}));
    const body =
      rawBody && typeof rawBody === 'object' && !Array.isArray(rawBody)
        ? (rawBody as Record<string, unknown>)
        : {};

    // Email is strictly derived from the verified identity token, never the request body.
    const email = session.email ? session.email.trim().toLowerCase() : null;
    const rawName = typeof body.name === 'string' ? body.name.trim().slice(0, 120) : '';
    const name = rawName || (email ? email.split('@')[0] : undefined);

    const user = await upsertUser(session.userId, email, name);
    if (!user) {
      return NextResponse.json({ error: 'Could not sync user profile.' }, { status: 503 });
    }
    return NextResponse.json({ synced: true, user });
  } catch {
    return NextResponse.json({ error: 'Could not sync user profile.' }, { status: 500 });
  }
}
