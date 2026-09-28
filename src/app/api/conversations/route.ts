import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { resolveSession, ownerKeysFor, buildGuestCookie, GUEST_COOKIE } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Conversation listing and creation, scoped to the caller's own identity.
 *
 * This endpoint previously had two serious problems:
 *   1. GET applied no owner filter at all, so it returned every conversation
 *      belonging to every user on the deployment.
 *   2. `DELETE()` took no arguments and called `prisma.conversation.deleteMany()`
 *      — a single request from any visitor permanently deleted every
 *      conversation for every user.
 *
 * Both are fixed: rows are always filtered to the resolved session, and the
 * bulk delete only ever targets the caller's own rows.
 */

export async function GET(req: NextRequest) {
  try {
    const session = await resolveSession(req);
    const { searchParams } = new URL(req.url);
    const query = searchParams.get('q');
    const folder = searchParams.get('folder');

    const ownerIds = ownerKeysFor(session);
    const isGuest = session.isGuest;

    if (isGuest && ownerIds.length === 0) {
      // No signed cookie yet: the caller owns nothing, so return an empty list
      // rather than leaking anything.
      return NextResponse.json({ conversations: [] });
    }

    const where: Record<string, unknown> = {
      userId: { in: ownerIds },
    };

    if (folder) where.folder = folder;
    if (query && query.trim().length > 0) {
      const searchTerm = query.trim();
      where.OR = [
        { title: { contains: searchTerm, mode: 'insensitive' } },
        { messages: { some: { content: { contains: searchTerm, mode: 'insensitive' } } } },
      ];
    }

    const conversations = await prisma.conversation.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      take: 200,
      include: {
        messages: {
          take: 1,
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    const response = NextResponse.json({ conversations: conversations || [] });
    if (session.isGuest && session.guestId && !req.cookies.get(GUEST_COOKIE)?.value) {
      response.headers.set('Set-Cookie', buildGuestCookie(session.guestId));
    }
    return response;
  } catch (err: unknown) {
    const error = err as Error;
    console.warn('[Conversations API] Database unavailable, returning empty list:', error.message);
    return NextResponse.json({ conversations: [] });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await resolveSession(req);
    const body = await req.json().catch(() => ({}));
    const ownerId = session.userId || session.guestId || null;

    const conversation = await prisma.conversation.create({
      data: {
        title: typeof body.title === 'string' ? body.title.slice(0, 200) : 'New Chat',
        userId: ownerId,
      },
    });

    const response = NextResponse.json({ conversation });
    if (session.isGuest && session.guestId && !req.cookies.get(GUEST_COOKIE)?.value) {
      response.headers.set('Set-Cookie', buildGuestCookie(session.guestId));
    }
    return response;
  } catch (err: unknown) {
    const error = err as Error;
    console.warn('[Conversations API] Could not persist new conversation to DB:', error.message);
    return NextResponse.json({ error: 'Could not create conversation' }, { status: 500 });
  }
}

/**
 * Clears the caller's own conversation history.
 *
 * Scoped to the resolved session — it must never be able to reach rows owned by
 * anyone else. Ownership is re-verified per row so a stale or forged owner id
 * cannot widen the blast radius.
 */
export async function DELETE(req: NextRequest) {
  try {
    const session = await resolveSession(req);
    const ownerIds = ownerKeysFor(session);

    if (session.isGuest && ownerIds.length === 0) {
      return NextResponse.json({ error: 'Nothing to delete.' }, { status: 400 });
    }

    const result = await prisma.conversation.deleteMany({
      where: { userId: { in: ownerIds } },
    });

    return NextResponse.json({ success: true, deleted: result.count });
  } catch (err: unknown) {
    const error = err as Error;
    console.warn('[Conversations API] Database delete error:', error.message);
    return NextResponse.json({ error: 'Failed to delete conversations' }, { status: 500 });
  }
}
