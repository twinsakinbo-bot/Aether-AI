import { NextRequest, NextResponse } from 'next/server';
import { defaultRouter } from '@/lib/ai/router';
import { getSystemPrompt, generateSmartTitlePrompt } from '@/lib/ai/system-prompt';
import { prisma } from '@/lib/db/prisma';
import { checkRateLimit } from '@/lib/security/rate-limiter';
import { Message } from '@/lib/ai/types';
import { getEntitlements, recordUsage, estimateTokens, isOverLimit } from '@/lib/usage/metering';
import { getUserById } from '@/lib/auth/server-user';
import { executeTool } from '@/lib/ai/tools';
import { TOOLS } from '@/lib/ai/tools';
import { canUseModel } from '@/lib/ai/model-access';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_TOOL_ROUNDS = 3;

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
      userId,
      memories,
      model: requestedModel,
    } = body;

    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return NextResponse.json(
        { error: 'Messages array is required and must not be empty.' },
        { status: 400 }
      );
    }

    let planId = 'free';
    if (userId && typeof userId === 'string') {
      const user = await getUserById(userId);
      if (user) planId = user.plan;
    }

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

    const entitlements = await getEntitlements(
      typeof userId === 'string' ? userId : null,
      planId
    );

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
      const ownerId = typeof userId === 'string' ? userId : undefined;
      if (!conversationId) {
        const newConv = await prisma.conversation.create({
          data: { title: 'New Chat', userId: ownerId },
        });
        conversationId = newConv.id;
      } else {
        const existingConv = await prisma.conversation.findUnique({
          where: { id: conversationId },
        });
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

    const memoryList: string[] = Array.isArray(memories)
      ? memories.filter((m: unknown): m is string => typeof m === 'string').slice(0, 50)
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
          let rounds = 0;
          let continueLoop = true;

          while (continueLoop && rounds <= MAX_TOOL_ROUNDS) {
            continueLoop = false;
            accumulatedContent = '';

            let currentToolCalls: Array<{ index: number; id?: string; function: { name?: string; arguments: string } }> = [];

            const aiStream = defaultRouter.streamResponse(processedMessages as Message[], options);

            for await (const chunk of aiStream) {
              if (chunk.provider) usedProvider = chunk.provider;
              if (chunk.model) usedModel = chunk.model;

              if (chunk.type === 'text' && chunk.content) {
                accumulatedContent += chunk.content;
                send({ type: 'text', content: chunk.content, provider: usedProvider, model: usedModel });
              } else if (chunk.type === 'tool_call' && chunk.toolCalls) {
                for (const tc of chunk.toolCalls) {
                  if (tc.index >= currentToolCalls.length) {
                    currentToolCalls.push({ index: tc.index, id: tc.id, function: { name: '', arguments: '' } });
                  }
                  const tcRef = currentToolCalls[tc.index];
                  if (tc.id) tcRef.id = tc.id;
                  if (tc.function?.name) tcRef.function.name = tc.function.name;
                  if (tc.function?.arguments) tcRef.function.arguments = (tcRef.function.arguments || '') + (tc.function.arguments || '');
                }
              } else if (chunk.type === 'error') {
                send(chunk);
              }
            }

            const detectedCalls: Array<{ name: string; arguments: string }> = [];
            for (const tc of currentToolCalls) {
              if (tc.function?.name && tc.function?.arguments) {
                try {
                  const args = JSON.parse(tc.function.arguments);
                  detectedCalls.push({ name: tc.function.name, arguments: JSON.stringify(args) });
                } catch {
                  // Invalid JSON, skip
                }
              }
            }

            if (detectedCalls.length > 0 && rounds < MAX_TOOL_ROUNDS) {
              rounds += 1;

              const toolResults = await Promise.all(
                detectedCalls.map(async (call) => {
                  try {
                    const args = JSON.parse(call.arguments);
                    const result = await executeTool({ tool: call.name, arguments: args });
                    return { call, result };
                  } catch {
                    return {
                      call,
                      result: { tool: call.name, ok: false, result: `Invalid arguments for ${call.name}` },
                    };
                  }
                })
              );

              for (const { call, result } of toolResults) {
                const tc = currentToolCalls.find((t) => t.function.name === call.name);
                const toolCallId = tc?.id || `call_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

                send({ type: 'tool', tool: call.name, arguments: call.arguments, toolCallId });
                send({ type: 'tool_result', tool: result.tool, ok: result.ok, result: result.result, toolCallId });
              }

              const toolCallMessage = {
                role: 'assistant' as const,
                content: null,
                tool_calls: detectedCalls.map((call, i) => ({
                  id: `call_${i}_${Date.now()}`,
                  type: 'function' as const,
                  function: { name: call.name, arguments: call.arguments },
                })),
              };

              const toolResultMessages = toolResults.map(({ result }, i) => ({
                role: 'tool' as const,
                content: result.result,
                tool_call_id: `call_${i}_${Date.now()}`,
              }));

              processedMessages = [
                ...processedMessages,
                toolCallMessage,
                ...toolResultMessages,
              ] as Message[];
              continueLoop = true;
            } else if (detectedCalls.length > 0 && rounds >= MAX_TOOL_ROUNDS) {
              send({ type: 'error', error: 'Tool limit reached. Please try again with a simpler request.' });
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
          await recordUsage(
            typeof userId === 'string' ? userId : null,
            clientIp,
            tokensUsed
          );

          send({ type: 'done', provider: usedProvider, model: usedModel });
        } catch (err: unknown) {
          const error = err as Error;
          send({ type: 'error', error: error.message || 'An unexpected error occurred.' });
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