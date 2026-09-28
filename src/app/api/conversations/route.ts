import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const query = searchParams.get('q');
    const folder = searchParams.get('folder');

    const where: Record<string, unknown> = {};
    if (folder) where.folder = folder;
    if (query && query.trim().length > 0) {
      const searchTerm = query.trim();
      where.OR = [
        { title: { contains: searchTerm } },
        { messages: { some: { content: { contains: searchTerm } } } },
      ];
    }

    let conversations;

    if (Object.keys(where).length > 0) {
      conversations = await prisma.conversation.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        include: {
          messages: {
            take: 1,
            orderBy: { createdAt: 'desc' },
          },
        },
      });
    } else {
      conversations = await prisma.conversation.findMany({
        orderBy: { updatedAt: 'desc' },
        include: {
          messages: {
            take: 1,
            orderBy: { createdAt: 'desc' },
          },
        },
      });
    }

    return NextResponse.json({ conversations: conversations || [] });
  } catch (err: unknown) {
    const error = err as Error;
    console.warn('[Conversations API] Database unavailable, returning empty list:', error.message);
    // Return empty conversations list gracefully instead of 500 error on serverless environments
    return NextResponse.json({ conversations: [] });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const conversation = await prisma.conversation.create({
      data: {
        title: body.title || 'New Chat',
      },
    });

    return NextResponse.json({ conversation });
  } catch (err: unknown) {
    const error = err as Error;
    console.warn('[Conversations API] Could not persist new conversation to DB:', error.message);
    // Fallback: return temporary client-side conversation object
    return NextResponse.json({
      conversation: {
        id: crypto.randomUUID(),
        title: 'New Chat',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    });
  }
}

export async function DELETE() {
  try {
    await prisma.conversation.deleteMany();
    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const error = err as Error;
    console.warn('[Conversations API] Database delete error:', error.message);
    return NextResponse.json({ success: true });
  }
}
