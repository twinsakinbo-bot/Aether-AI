import { NextRequest, NextResponse } from 'next/server';
import { upsertUser } from '@/lib/auth/server-user';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { id, email, name } = body;

    if (!id || typeof id !== 'string') {
      return NextResponse.json({ error: 'User id is required.' }, { status: 400 });
    }

    const user = await upsertUser(id, email ?? null, name);
    if (!user) {
      return NextResponse.json({ synced: false });
    }
    return NextResponse.json({ synced: true, user });
  } catch (err: unknown) {
    const error = err as Error;
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}