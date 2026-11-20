import { prisma } from '@/lib/db/prisma';

/**
 * The playground's conversations.
 *
 * The playground is a place to try a model, and a conversation is the unit
 * that makes it useful: the second turn is where a model shows what it is
 * like, and a user who has to retype the context every time is not really
 * testing anything.
 *
 * Everything here is scoped to the account. A conversation is nobody else's.
 */

export interface ConversationSummary {
  id: string;
  title: string;
  model: string | null;
  systemPrompt: string | null;
  presetId: string | null;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  model: string | null;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  latencyMs: number;
  createdAt: string;
}

/** The most recent conversations, newest first. */
export async function listConversations(userId: string, limit = 50): Promise<ConversationSummary[]> {
  try {
    const safeLimit = Math.min(100, Math.max(1, Number.isFinite(limit) ? Math.floor(limit) : 50));
    const rows = await prisma.chatConversation.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
      take: safeLimit,
      include: { _count: { select: { messages: true } } },
    });

    return rows.map((row) => ({
      id: row.id,
      title: row.title,
      model: row.model,
      systemPrompt: row.systemPrompt,
      presetId: row.presetId,
      messageCount: row._count.messages,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }));
  } catch {
    return [];
  }
}

/** One conversation with its messages, or null when it is not the caller's. */
export async function getConversation(
  userId: string,
  conversationId: string
): Promise<{ conversation: ConversationSummary; messages: ConversationMessage[] } | null> {
  try {
    const row = await prisma.chatConversation.findFirst({
      where: { id: conversationId, userId },
      include: {
        _count: { select: { messages: true } },
        messages: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!row) return null;

    return {
      conversation: {
        id: row.id,
        title: row.title,
        model: row.model,
        systemPrompt: row.systemPrompt,
        presetId: row.presetId,
        messageCount: row._count.messages,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      },
      messages: row.messages.map((message) => ({
        id: message.id,
        role: message.role === 'assistant' ? 'assistant' : message.role === 'system' ? 'system' : 'user',
        content: message.content,
        model: message.model,
        inputTokens: message.inputTokens,
        outputTokens: message.outputTokens,
        totalTokens: message.totalTokens,
        latencyMs: message.latencyMs,
        createdAt: message.createdAt.toISOString(),
      })),
    };
  } catch {
    return null;
  }
}

/** Starts a conversation. */
export async function createConversation(
  userId: string,
  input: { title?: string; model?: string; systemPrompt?: string; presetId?: string }
): Promise<ConversationSummary | null> {
  try {
    const row = await prisma.chatConversation.create({
      data: {
        userId,
        title: (input.title || 'New chat').slice(0, 120),
        model: input.model || null,
        systemPrompt: input.systemPrompt?.slice(0, 4000) || null,
        presetId: input.presetId || null,
      },
    });

    return {
      id: row.id,
      title: row.title,
      model: row.model,
      systemPrompt: row.systemPrompt,
      presetId: row.presetId,
      messageCount: 0,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  } catch {
    return null;
  }
}

/**
 * Adds a message to a conversation.
 *
 * The first user message names the conversation, because a list of chats all
 * called "New chat" is a list nobody can use.
 */
export async function addMessage(
  userId: string,
  conversationId: string,
  message: {
    role: 'user' | 'assistant' | 'system';
    content: string;
    model?: string | null;
    inputTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
    latencyMs?: number;
  }
): Promise<boolean> {
  try {
    const conversation = await prisma.chatConversation.findFirst({
      where: { id: conversationId, userId },
      select: { id: true, title: true },
    });
    if (!conversation) return false;

    const nextTitle =
      conversation.title === 'New chat' && message.role === 'user'
        ? message.content.replace(/\s+/g, ' ').trim().slice(0, 60)
        : '';

    const run = async (db: typeof prisma) => {
      await db.chatMessage.create({
        data: {
          conversationId,
          role: message.role,
          content: message.content,
          model: message.model || null,
          inputTokens: message.inputTokens || 0,
          outputTokens: message.outputTokens || 0,
          totalTokens: message.totalTokens || 0,
          latencyMs: message.latencyMs || 0,
        },
      });

      await db.chatConversation.update({
        where: { id: conversationId },
        data: {
          ...(nextTitle ? { title: nextTitle } : {}),
          updatedAt: new Date(),
        },
      });
    };

    if (typeof prisma.$transaction === 'function') {
      await prisma.$transaction(async (tx) => run((tx ?? prisma) as typeof prisma));
    } else {
      await run(prisma);
    }

    return true;
  } catch {
    return false;
  }
}

/** Removes a conversation and everything in it. */
export async function deleteConversation(userId: string, conversationId: string): Promise<boolean> {
  try {
    const result = await prisma.chatConversation.deleteMany({
      where: { id: conversationId, userId },
    });
    return result.count > 0;
  } catch {
    return false;
  }
}

export interface PresetSummary {
  id: string;
  name: string;
  description: string | null;
  systemPrompt: string;
  icon: string | null;
}

/** The saved system prompts the caller has. */
export async function listPresets(userId: string): Promise<PresetSummary[]> {
  try {
    const rows = await prisma.promptPreset.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
      take: 100,
    });

    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      description: row.description,
      systemPrompt: row.systemPrompt,
      icon: row.icon,
    }));
  } catch {
    return [];
  }
}

/** Saves a system prompt. */
export async function createPreset(
  userId: string,
  input: { name: string; description?: string; systemPrompt: string; icon?: string }
): Promise<PresetSummary | null> {
  try {
    const safeIcon = input.icon
      ? Array.from(input.icon.trim()).slice(0, 8).join('') || null
      : null;

    const row = await prisma.promptPreset.create({
      data: {
        userId,
        name: input.name.trim().slice(0, 80),
        description: input.description?.trim().slice(0, 200) || null,
        systemPrompt: input.systemPrompt.trim().slice(0, 4000),
        icon: safeIcon,
      },
    });

    return {
      id: row.id,
      name: row.name,
      description: row.description,
      systemPrompt: row.systemPrompt,
      icon: row.icon,
    };
  } catch {
    return null;
  }
}

/** Removes a saved system prompt. */
export async function deletePreset(userId: string, presetId: string): Promise<boolean> {
  try {
    const result = await prisma.promptPreset.deleteMany({
      where: { id: presetId, userId },
    });
    return result.count > 0;
  } catch {
    return false;
  }
}
