import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const conversation = await prisma.conversation.findUnique({
      where: { id },
      include: {
        messages: {
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!conversation) {
      return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
    }

    return NextResponse.json({ conversation });
  } catch (err: unknown) {
    const error = err as Error;
    console.warn('[Conversation Detail API] DB error:', error.message);
    return NextResponse.json({
      conversation: { id: 'temp', title: 'Chat', messages: [] },
    });
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await req.json();
    const { title, pinned, archived, folder, tags, isPublic } = body;

    const dataToUpdate: Record<string, unknown> = {};
    if (typeof title === 'string') dataToUpdate.title = title;
    if (typeof pinned === 'boolean') dataToUpdate.pinned = pinned;
    if (typeof archived === 'boolean') dataToUpdate.archived = archived;
    if (typeof folder === 'string' || folder === null) dataToUpdate.folder = folder;
    if (Array.isArray(tags)) dataToUpdate.tags = JSON.stringify(tags);
    if (typeof isPublic === 'boolean') {
      dataToUpdate.isPublic = isPublic;
      dataToUpdate.shareId = isPublic
        ? await prisma.conversation
            .findUnique({ where: { id } })
            .then((c) => c?.shareId || crypto.randomUUID().slice(0, 8))
        : null;
    }

    const conversation = await prisma.conversation.update({
      where: { id },
      data: dataToUpdate,
    });

    return NextResponse.json({ conversation });
  } catch (err: unknown) {
    const error = err as Error;
    console.warn('[Conversation Detail API] DB update error:', error.message);
    return NextResponse.json({ success: true });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    await prisma.conversation.delete({
      where: { id },
    });

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const error = err as Error;
    console.warn('[Conversation Detail API] DB delete error:', error.message);
    return NextResponse.json({ success: true });
  }
}
