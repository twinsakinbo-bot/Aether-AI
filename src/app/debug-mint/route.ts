import { NextResponse } from 'next/server';
import { createHmac } from 'crypto';
import { prisma } from '@/lib/db/prisma';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * A temporary endpoint that mints a session token for an existing account.
 *
 * It exists so the two-tab sign-in scenario can be tested in a browser: a
 * stale tab holding an invalidated refresh token, and a fresh sign-in that
 * replaces it. It is removed once the check is done.
 */
export async function GET() {
  const secret = process.env.SUPABASE_JWT_SECRET?.trim();
  if (!secret || secret.length < 16) {
    return NextResponse.json({ error: 'No secret.' }, { status: 500 });
  }

  const user = await prisma.user.findFirst({ select: { id: true, email: true } });
  if (!user) {
    return NextResponse.json({ error: 'No user.' }, { status: 404 });
  }

  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      sub: user.id,
      aud: 'authenticated',
      role: 'authenticated',
      email: user.email,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 3600,
      session_id: 'diagnostic',
      is_anonymous: false,
    })
  ).toString('base64url');
  const signature = createHmac('sha256', secret)
    .update(`${header}.${payload}`)
    .digest('base64url');

  return NextResponse.json(
    { token: `${header}.${payload}.${signature}`, sub: user.id, email: user.email },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
