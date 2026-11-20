import { NextRequest, NextResponse } from 'next/server';
import { resolveSession } from '@/lib/auth/session';
import { getConversation, deleteConversation } from '@/lib/gateway/playground';
import { checkRateLimit } from '@/lib/security/rate-limiter';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** One conversation and its messages, or nothing when it is not the caller's. */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await resolveSession(req);
  if (session.isGuest || !session.userId) {
    return NextResponse.json({ error: 'Sign in to see your conversations.' }, { status: 401 });
  }

  const rateLimit = checkRateLimit(`conversations:read:${session.userId}`, 120, 60_000);
  if (!rateLimit.allowed) {
    return NextResponse.json({ error: 'Too many requests.' }, { status: 429 });
  }

  const { id } = await params;
  const trimmedId = (id || '').trim();
  if (!trimmedId) {
    return NextResponse.json({ error: 'That conversation does not exist.' }, { status: 404 });
  }

  const found = await getConversation(session.userId, trimmedId);
  if (!found) {
    return NextResponse.json({ error: 'That conversation does not exist.' }, { status: 404 });
  }

  return NextResponse.json({ data: found });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await resolveSession(req);
  if (session.isGuest || !session.userId) {
    return NextResponse.json({ error: 'Sign in to manage your conversations.' }, { status: 401 });
  }

  const rateLimit = checkRateLimit(`conversations:write:${session.userId}`, 60, 60_000);
  if (!rateLimit.allowed) {
    return NextResponse.json({ error: 'Too many requests.' }, { status: 429 });
  }

  const { id } = await params;
  const trimmedId = (id || '').trim();
  if (!trimmedId) {
    return NextResponse.json({ error: 'That conversation does not exist.' }, { status: 404 });
  }

  const removed = await deleteConversation(session.userId, trimmedId);
  if (!removed) {
    return NextResponse.json({ error: 'That conversation does not exist.' }, { status: 404 });
  }

  return NextResponse.json({ data: { removed: true } });
}
