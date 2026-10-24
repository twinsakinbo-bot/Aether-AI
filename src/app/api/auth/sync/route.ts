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

    if (!session.userId) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}) as Record<string, unknown>);
    const email =
      typeof body.email === 'string' && body.email.trim()
        ? body.email.trim()
        : session.email;
    const name =
      typeof body.name === 'string' && body.name.trim()
        ? body.name.trim()
        : email
          ? email.split('@')[0]
          : undefined;

    const user = await upsertUser(session.userId, email, name);
    if (!user) {
      return NextResponse.json({ synced: false });
    }
    return NextResponse.json({ synced: true, user });
  } catch (err: unknown) {
    const error = err as Error;
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
