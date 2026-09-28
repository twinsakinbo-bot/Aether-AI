import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { resolveSession, ownerKeysFor } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Loads a conversation only if the caller owns it.
 *
 * Previously this returned any conversation by id, so anyone who learned or
 * guessed a conversation id could read the full transcript — and PATCH/DELETE
 * let them rename, republish, or destroy it.
 */
async function loadOwnedConversation(req: NextRequest, id: string) {
  const session = await resolveSession(req);
  const conversation = await prisma.conversation.findUnique({
    where: { id },
    include: { messages: { orderBy: { createdAt: 'asc' } } },
  });

  if (!conversation) return { session, conversation: null, authorized: false };

  // Rows with no owner predate guest scoping and are treated as unowned:
  // nobody may act on them by id alone.
  const authorized = Boolean(
    conversation.userId && ownerKeysFor(session).includes(conversation.userId)
  );

  return { session, conversation, authorized };
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { conversation, authorized } = await loadOwnedConversation(req, id);

    if (!conversation) {
      return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
    }
    if (!authorized) {
      return NextResponse.json({ error: 'You do not have access to this conversation.' }, { status: 403 });
    }

    return NextResponse.json({ conversation });
  } catch (err: unknown) {
    const error = err as Error;
    console.warn('[Conversation Detail API] DB error:', error.message);
    return NextResponse.json({ error: 'Failed to load conversation' }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { conversation, authorized } = await loadOwnedConversation(req, id);

    if (!conversation) {
      return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
    }
    if (!authorized) {
      return NextResponse.json({ error: 'You do not have access to this conversation.' }, { status: 403 });
    }

    const body = await req.json();
    const { title, pinned, archived, folder, tags, isPublic } = body;

    const dataToUpdate: Record<string, unknown> = {};
    if (typeof title === 'string') dataToUpdate.title = title.slice(0, 200);
    if (typeof pinned === 'boolean') dataToUpdate.pinned = pinned;
    if (typeof archived === 'boolean') dataToUpdate.archived = archived;
    if (typeof folder === 'string' || folder === null) dataToUpdate.folder = folder;
    if (Array.isArray(tags)) dataToUpdate.tags = JSON.stringify(tags.slice(0, 32));
    if (typeof isPublic === 'boolean') {
      dataToUpdate.isPublic = isPublic;
      // Reuse the existing share id so re-publishing does not invalidate links.
      dataToUpdate.shareId = isPublic ? conversation.shareId || crypto.randomUUID().slice(0, 8) : null;
    }

    const updated = await prisma.conversation.update({
      where: { id },
      data: dataToUpdate,
    });

    return NextResponse.json({ conversation: updated });
  } catch (err: unknown) {
    const error = err as Error;
    console.warn('[Conversation Detail API] DB update error:', error.message);
    return NextResponse.json({ error: 'Failed to update conversation' }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { conversation, authorized } = await loadOwnedConversation(req, id);

    if (!conversation) {
      return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
    }
    if (!authorized) {
      return NextResponse.json({ error: 'You do not have access to this conversation.' }, { status: 403 });
    }

    await prisma.conversation.delete({ where: { id } });

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const error = err as Error;
    console.warn('[Conversation Detail API] DB delete error:', error.message);
    return NextResponse.json({ error: 'Failed to delete conversation' }, { status: 500 });
  }
}
