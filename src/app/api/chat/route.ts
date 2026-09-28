import { NextRequest, NextResponse } from 'next/server';
import { defaultRouter } from '@/lib/ai/router';
import { getSystemPrompt, generateSmartTitlePrompt } from '@/lib/ai/system-prompt';
import { prisma } from '@/lib/db/prisma';
import { checkRateLimit, getClientIp } from '@/lib/security/rate-limiter';
import { Message } from '@/lib/ai/types';
import { getEntitlements, recordUsage, estimateTokens, isOverLimit } from '@/lib/usage/metering';
import { executeTool, TOOLS } from '@/lib/ai/tools';
import { runToolLoop } from '@/lib/ai/tool-loop';
import { canUseModel } from '@/lib/ai/model-access';
import { resolveSession, ownerKeysFor, buildGuestCookie, GUEST_COOKIE } from '@/lib/auth/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_TOOL_ROUNDS = 3;

export async function POST(req: NextRequest) {
  try {
    const clientIp = getClientIp(req as unknown as Parameters<typeof getClientIp>[0]);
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
      model: requestedModel,
    } = body;

    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return NextResponse.json(
        { error: 'Messages array is required and must not be empty.' },
        { status: 400 }
      );
    }

    // Identity is derived from the request (verified token or signed guest
    // cookie). A `userId` in the body is deliberately ignored — trusting it
    // previously let any caller assume another user's plan and conversations.
    const session = await resolveSession(req);
    const planId = session.plan;
    const ownerId = session.userId || session.guestId || null;

    if (typeof requestedModel === 'string' && requestedModel.trim()) {
      if (!canUseModel(planId, requestedModel.trim())) {
        return NextResponse.json(
          {
            error: 'This model is available on the Pro plan. Upgrade to continue.',
            code: 'model_upgrade_required',
            requiredPlan: 'pro',
            model: requestedModel.trim(),
          },
          { status: 402 }
        );
      }
    }

    const entitlements = await getEntitlements(session.userId, planId);

    if (isOverLimit(entitlements)) {
      return NextResponse.json(
        {
          error: 'You have reached your plan limit. Upgrade to continue.',
          code: 'plan_limit',
          entitlements,
        },
        { status: 402 }
      );
    }

    const lastUserMessage = messages[messages.length - 1];
    if (!lastUserMessage || lastUserMessage.role !== 'user') {
      return NextResponse.json(
        { error: 'Last message must be from the user.' },
        { status: 400 }
      );
    }

    const imageAttachments: { name: string; dataUrl: string }[] = [];
    let processedMessages = [...messages];
    if (attachments && Array.isArray(attachments) && attachments.length > 0) {
      let attachmentTextContext = '\n\n--- ATTACHED DOCUMENTS FOR CONTEXT ---\n';
      attachments.forEach((att: { name: string; text?: string; dataUrl?: string; type?: string }) => {
        if (att.dataUrl && att.type?.startsWith('image/')) {
          imageAttachments.push({ name: att.name, dataUrl: att.dataUrl });
        } else {
          attachmentTextContext += `\n[Document: ${att.name}]\n${att.text || ''}\n`;
        }
      });
      attachmentTextContext += '--- END ATTACHED DOCUMENTS ---';

      processedMessages[processedMessages.length - 1] = {
        ...lastUserMessage,
        content: lastUserMessage.content + attachmentTextContext,
      };
    }

    let conversationId = inputConversationId;

    try {
      if (!conversationId) {
        const newConv = await prisma.conversation.create({
          data: { title: 'New Chat', userId: ownerId },
        });
        conversationId = newConv.id;
      } else {
        // Ownership gate: a caller must not be able to append to, or read, a
        // conversation merely by guessing or leaking its id.
        const existingConv = await prisma.conversation.findUnique({
          where: { id: conversationId },
          select: { userId: true, isPublic: true },
        });

        if (existingConv && existingConv.userId) {
          const allowed = ownerKeysFor(session);
          if (!allowed.includes(existingConv.userId)) {
            return NextResponse.json(
              { error: 'You do not have access to this conversation.' },
              { status: 403 }
            );
          }
        }

        if (!existingConv) {
          const newConv = await prisma.conversation.create({
            data: { id: conversationId, title: 'New Chat', userId: ownerId },
          });
          conversationId = newConv.id;
        }
      }
    } catch (dbErr) {
      console.warn('[Chat API] Could not create/find conversation in DB:', dbErr);
      if (!conversationId) {
        conversationId = crypto.randomUUID();
      }
    }

    try {
      await prisma.message.create({
        data: {
          conversationId,
          role: 'user',
          content: lastUserMessage.content,
          attachments: attachments ? JSON.stringify(attachments) : null,
        },
      });
    } catch (msgErr) {
      console.warn('[Chat API] Could not record user message in DB:', msgErr);
    }

    (async () => {
      try {
        const messageCount = await prisma.message.count({
          where: { conversationId },
        });

        if (messageCount <= 1) {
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
        }
      } catch {
        // Title generation failure is non-blocking
      }
    })();

    const memoryList: string[] = Array.isArray(body.memories)
      ? body.memories.filter((m: unknown): m is string => typeof m === 'string').slice(0, 50)
      : [];
    const systemPrompt = getSystemPrompt(customPrompt, userProfile, memoryList);
    const encoder = new TextEncoder();
    let accumulatedContent = '';
    let usedProvider = 'groq';
    let usedModel = 'unknown';

    const stream = new ReadableStream({
      async start(controller) {
        const send = (payload: unknown) => {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
        };

        send({ type: 'meta', conversationId });

        const options = {
          systemPrompt,
          images: imageAttachments.length > 0 ? imageAttachments.map((i) => i.dataUrl) : undefined,
          tools: TOOLS,
          model: typeof requestedModel === 'string' && requestedModel.trim() ? requestedModel.trim() : undefined,
        };

        try {
          // Text from EVERY round is accumulated, not just the last one, so a
          // reply that used tools is not truncated in the saved transcript.
          for await (const event of runToolLoop({
            initialMessages: processedMessages as Message[],
            options,
            maxToolRounds: MAX_TOOL_ROUNDS,
            stream: (msgs, opts) => defaultRouter.streamResponse(msgs, opts),
            execute: ({ name, arguments: args }) => executeTool({ tool: name, arguments: args }),
          })) {
            switch (event.type) {
              case 'text':
                accumulatedContent += event.content;
                send({ type: 'text', content: event.content, provider: usedProvider, model: usedModel });
                break;
              case 'tool_call':
                send({ type: 'tool', tool: event.name, arguments: event.arguments, toolCallId: event.id });
                break;
              case 'tool_result':
                send({ type: 'tool_result', tool: event.name, ok: event.ok, result: event.result, toolCallId: event.id });
                break;
              case 'error':
                send({ type: 'error', error: event.error });
                break;
              case 'done':
                if (event.provider) usedProvider = event.provider;
                if (event.model) usedModel = event.model;
                send({ type: 'done', provider: usedProvider, model: usedModel });
                break;
            }
          }

          if (accumulatedContent.trim().length > 0) {
            try {
              await prisma.message.create({
                data: {
                  conversationId,
                  role: 'assistant',
                  content: accumulatedContent,
                  metadata: JSON.stringify({ provider: usedProvider, model: usedModel }),
                },
              });
            } catch (dbSaveErr) {
              console.warn('[Chat API] Could not record assistant message in DB:', dbSaveErr);
            }
          }

          const tokensUsed =
            estimateTokens(lastUserMessage.content) + estimateTokens(accumulatedContent);
          await recordUsage(session.userId, clientIp, tokensUsed);
        } catch (err: unknown) {
          const error = err as Error;
          send({ type: 'error', error: error.message || 'An unexpected error occurred.' });
        } finally {
          controller.close();
        }
      },
    });

    const responseHeaders: Record<string, string> = {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    };

    // Guests need a stable, signed owner id so their conversations stay theirs
    // across requests. Only set it when it is actually new.
    if (session.isGuest && session.guestId && !req.cookies.get(GUEST_COOKIE)?.value) {
      responseHeaders['Set-Cookie'] = buildGuestCookie(session.guestId);
    }

    return new NextResponse(stream, { headers: responseHeaders });
  } catch (err: unknown) {
    const error = err as Error;
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}