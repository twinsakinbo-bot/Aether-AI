import { NextRequest, NextResponse } from 'next/server';
import { defaultRouter } from '@/lib/ai/router';
import { getSystemPrompt, generateSmartTitlePrompt } from '@/lib/ai/system-prompt';
import { prisma } from '@/lib/db/prisma';
import { checkRateLimit } from '@/lib/security/rate-limiter';
import { Message } from '@/lib/ai/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const clientIp = req.headers.get('x-forwarded-for') || 'local-client';
    const rateLimit = checkRateLimit(clientIp, 30, 60_000);

    if (!rateLimit.allowed) {
      return NextResponse.json(
        {
          error: `Rate limit exceeded. Please wait ${rateLimit.resetSeconds} seconds before sending another message.`,
        },
        { status: 429 }
      );
    }

    const body = await req.json();
    const {
      conversationId: inputConversationId,
      messages,
      systemPrompt: customPrompt,
      attachments,
      userProfile,
    } = body;

    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return NextResponse.json(
        { error: 'Messages array is required and must not be empty.' },
        { status: 400 }
      );
    }

    const lastUserMessage = messages[messages.length - 1];
    if (!lastUserMessage || lastUserMessage.role !== 'user') {
      return NextResponse.json(
        { error: 'Last message must be from the user.' },
        { status: 400 }
      );
    }

    let processedMessages = [...messages];
    if (attachments && Array.isArray(attachments) && attachments.length > 0) {
      let attachmentTextContext = '\n\n--- ATTACHED DOCUMENTS FOR CONTEXT ---\n';
      attachments.forEach((att: { name: string; text: string }) => {
        attachmentTextContext += `\n[Document: ${att.name}]\n${att.text}\n`;
      });
      attachmentTextContext += '--- END ATTACHED DOCUMENTS ---';

      processedMessages[processedMessages.length - 1] = {
        ...lastUserMessage,
        content: lastUserMessage.content + attachmentTextContext,
      };
    }

    let conversationId = inputConversationId;

    if (!conversationId) {
      const newConv = await prisma.conversation.create({
        data: {
          title: 'New Chat',
        },
      });
      conversationId = newConv.id;
    } else {
      const existingConv = await prisma.conversation.findUnique({
        where: { id: conversationId },
      });
      if (!existingConv) {
        const newConv = await prisma.conversation.create({
          data: {
            id: conversationId,
            title: 'New Chat',
          },
        });
        conversationId = newConv.id;
      }
    }

    await prisma.message.create({
      data: {
        conversationId,
        role: 'user',
        content: lastUserMessage.content,
        attachments: attachments ? JSON.stringify(attachments) : null,
      },
    });

    const messageCount = await prisma.message.count({
      where: { conversationId },
    });

    // Auto-generate concise 2-4 word AI chat title on first turn
    if (messageCount <= 1) {
      (async () => {
        try {
          const titlePrompt = generateSmartTitlePrompt(lastUserMessage.content);
          const titleResponse = await defaultRouter.generateResponse([
            { role: 'user', content: titlePrompt },
          ]);
          const cleanTitle = titleResponse.content.trim().replace(/^["']|["']$/g, '');
          if (cleanTitle) {
            await prisma.conversation.update({
              where: { id: conversationId },
              data: { title: cleanTitle.slice(0, 40) },
            });
          }
        } catch {
          const fallbackTitle = lastUserMessage.content.slice(0, 30) + '...';
          await prisma.conversation.update({
            where: { id: conversationId },
            data: { title: fallbackTitle },
          });
        }
      })();
    }

    const systemPrompt = getSystemPrompt(customPrompt, userProfile);
    const encoder = new TextEncoder();
    let accumulatedContent = '';
    let usedProvider = 'groq';
    let usedModel = 'unknown';

    const stream = new ReadableStream({
      async start(controller) {
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify({ type: 'meta', conversationId })}\n\n`)
        );

        try {
          const aiStream = defaultRouter.streamResponse(processedMessages as Message[], { systemPrompt });

          for await (const chunk of aiStream) {
            if (chunk.provider) usedProvider = chunk.provider;
            if (chunk.model) usedModel = chunk.model;

            if (chunk.type === 'text' && chunk.content) {
              accumulatedContent += chunk.content;
            }

            controller.enqueue(encoder.encode(`data: ${JSON.stringify(chunk)}\n\n`));
          }

          if (accumulatedContent.trim().length > 0) {
            await prisma.message.create({
              data: {
                conversationId,
                role: 'assistant',
                content: accumulatedContent,
                metadata: JSON.stringify({
                  provider: usedProvider,
                  model: usedModel,
                }),
              },
            });
          }
        } catch (err: unknown) {
          const error = err as Error;
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({
                type: 'error',
                error: error.message || 'An unexpected error occurred.',
              })}\n\n`
            )
          );
        } finally {
          controller.close();
        }
      },
    });

    return new NextResponse(stream, {
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      },
    });
  } catch (err: unknown) {
    const error = err as Error;
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}
