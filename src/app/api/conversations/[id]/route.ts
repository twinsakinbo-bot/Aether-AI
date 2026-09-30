import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { resolveSession } from '@/lib/auth/session';
import { ownedByWhere } from '@/lib/auth/ownership';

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
  // Scope the read to the caller's own rows rather than fetching by id and
  // checking afterwards, so an unauthorized id never loads its messages at all.
  const conversation = await prisma.conversation.findFirst({
    where: { AND: [{ id }, ownedByWhere(session)] },
    include: { messages: { orderBy: { createdAt: 'asc' } } },
  });

  return { session, conversation };
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { conversation } = await loadOwnedConversation(req, id);

    // 404 rather than 403 for both "missing" and "not yours", so the endpoint
    // cannot be used to probe which conversation ids exist.
    if (!conversation) {
      return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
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
    const { conversation } = await loadOwnedConversation(req, id);

    if (!conversation) {
      return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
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
    const { conversation } = await loadOwnedConversation(req, id);

    if (!conversation) {
      return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
    }

    await prisma.conversation.delete({ where: { id } });

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const error = err as Error;
    console.warn('[Conversation Detail API] DB delete error:', error.message);
    return NextResponse.json({ error: 'Failed to delete conversation' }, { status: 500 });
  }
}
