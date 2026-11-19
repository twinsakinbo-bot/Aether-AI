import { NextRequest, NextResponse } from 'next/server';
import { resolveSession } from '@/lib/auth/session';
import { autoSelectModel, isAutoModelSlug, resolveModel, routeStream } from '@/lib/gateway/router';
import {
  checkQuota,
  estimateRequestTokens,
  planCanUsePaidModels,
  rateLimitsFor,
  recordRequest,
  userHasWalletBalance,
} from '@/lib/gateway/usage';
import { resolvePlanId } from '@/lib/billing/plans';
import { checkRateLimit } from '@/lib/security/rate-limiter';
import {
  addMessage,
  createConversation,
  getConversation,
} from '@/lib/gateway/playground';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * The playground endpoint.
 *
 * It runs the same routing, failover, and metering as the public gateway, but
 * it authenticates with the user's account session rather than an API key, so
 * somebody can try a model before creating a key.
 *
 * The request body and the response format match the public gateway, so
 * moving a prompt from the playground into real code is a copy of the
 * request body and nothing else.
 */

interface PlaygroundBody {
  model?: string;
  messages?: Array<{ role: string; content: string }>;
  temperature?: number;
  maxTokens?: number;
  /** The conversation to append to. A new one is started when it is absent. */
  conversationId?: string;
  /** The system prompt in force for this conversation. */
  systemPrompt?: string;
  /** The saved prompt this conversation was started from. */
  presetId?: string;
}

export async function POST(req: NextRequest) {
  const session = await resolveSession(req);
  if (session.isGuest || !session.userId) {
    return NextResponse.json(
      { error: 'Sign in to use the playground.' },
      { status: 401 }
    );
  }

  let body: PlaygroundBody;
  try {
    body = (await req.json()) as PlaygroundBody;
  } catch {
    return NextResponse.json({ error: 'The request body is not valid JSON.' }, { status: 400 });
  }

  if (!Array.isArray(body.messages) || body.messages.length === 0) {
    return NextResponse.json(
      { error: 'A prompt is required.' },
      { status: 400 }
    );
  }

  const plan = resolvePlanId(session.plan || 'free');
  const requested = (body.model || 'auto').trim();
  const isAuto = isAutoModelSlug(requested);
  // Captured here because the narrowing does not survive into the closure
  // below, and the closure is where the messages are written.
  const userId = session.userId;

  const limits = await rateLimitsFor(plan);
  const rateLimit = checkRateLimit(`playground:${userId}`, limits.requestsPerMinute, 60_000);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        error: `Rate limit exceeded (${limits.requestsPerMinute} requests/min). Retry in ${rateLimit.resetSeconds}s.`,
      },
      {
        status: 429,
        headers: {
          'Retry-After': String(rateLimit.resetSeconds),
          'X-RateLimit-Limit': String(limits.requestsPerMinute),
          'X-RateLimit-Remaining': String(rateLimit.remaining),
          'X-RateLimit-Reset': String(rateLimit.resetSeconds),
        },
      }
    );
  }

  // The free plan reaches the free models only unless the user topped up their wallet.
  const canUsePaid = planCanUsePaidModels(plan) || (await userHasWalletBalance(session.userId));

  let model = isAuto
    ? await autoSelectModel({ prefersFree: plan === 'free' })
    : await resolveModel(requested);

  if (!model && isAuto && plan === 'free' && canUsePaid) {
    model = await autoSelectModel({ prefersFree: false });
  }

  if (!model) {
    if (isAuto) {
      return NextResponse.json(
        { error: 'No model is available right now. Please try again shortly.' },
        { status: 503 }
      );
    }
    return NextResponse.json(
      { error: 'That model is not available. Pick another one from the list.' },
      { status: 404 }
    );
  }

  // Only a language model can answer a chat completion.
  if (!model.capabilities.includes('chat')) {
    return NextResponse.json(
      { error: `"${model.slug}" is not a chat model.` },
      { status: 400 }
    );
  }

  if (!model.isFree && !canUsePaid) {
    return NextResponse.json(
      {
        error: `"${model.slug}" is a metered model. Upgrade the plan or top up your wallet to try it.`,
        code: 'model_upgrade_required',
        requiredPlan: 'pro',
      },
      { status: 402 }
    );
  }

  const estimate = estimateRequestTokens(body.messages);
  const { allowed, quota, limit } = await checkQuota(session.userId, plan, estimate);

  if (!allowed) {
    const message =
      limit === 'daily'
        ? "You have used today's token allowance for this plan. It resets at midnight UTC."
        : limit === 'signup'
          ? 'You have used the tokens your account was given when you signed up. Choose a plan to keep going.'
          : 'Your monthly token allowance is used up. Upgrade the plan to keep going.';

    return NextResponse.json(
      {
        error: message,
        code: 'insufficient_quota',
        limit: limit ?? 'monthly',
        quota,
      },
      { status: 402 }
    );
  }

  // The conversation this belongs to. A new one is started when the caller
  // did not name one, so a first prompt always has somewhere to live.
  let conversationId = body.conversationId?.trim() || '';
  let existingConversation: Awaited<ReturnType<typeof getConversation>> = null;
  if (conversationId) {
    existingConversation = await getConversation(userId, conversationId);
    if (!existingConversation) conversationId = '';
  }
  if (!conversationId) {
    const created = await createConversation(userId, {
      model: isAuto ? 'auto' : requested,
      systemPrompt: body.systemPrompt?.trim(),
      presetId: body.presetId,
    });
    conversationId = created?.id || '';
  }

  const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [];

  // Include prior conversation history when the caller only sent the newest user turn.
  if (existingConversation && body.messages.length === 1 && existingConversation.messages.length > 0) {
    for (const prev of existingConversation.messages) {
      if (prev.role === 'user' || prev.role === 'assistant' || prev.role === 'system') {
        messages.push({ role: prev.role, content: prev.content });
      }
    }
  }

  for (const m of body.messages) {
    messages.push({
      role: m.role as 'system' | 'user' | 'assistant',
      content: m.content,
    });
  }

  // The system prompt in force, if the conversation has one.
  const systemPrompt =
    body.systemPrompt?.trim() || existingConversation?.conversation.systemPrompt?.trim();
  if (systemPrompt && !messages.some((m) => m.role === 'system')) {
    messages.unshift({ role: 'system', content: systemPrompt });
  }

  const options = {
    temperature: typeof body.temperature === 'number' ? body.temperature : undefined,
    maxTokens: typeof body.maxTokens === 'number' ? body.maxTokens : 16384,
    timeoutMs: 120_000,
    allowSubstitute: isAuto,
    prefersFree: !canUsePaid,
  };

  // The user's own message is kept, so the conversation reads back the way it
  // was had.
  const lastUserMessage = [...body.messages].reverse().find((m) => m.role === 'user');
  if (conversationId && lastUserMessage) {
    await addMessage(userId, conversationId, {
      role: 'user',
      content: lastUserMessage.content,
    });
  }

  const encoder = new TextEncoder();
  const startedAt = Date.now();
  let provider = model.providerName;
  let upstream = model.upstreamModel;
  let servedSlug = model.slug;
  let usedSubstitute = false;
  let failure: string | null = null;
  let upstreamFailure: string | null = null;
  let answer = '';
  let inputTokens = 0;
  let outputTokens = 0;

  const stream = new ReadableStream({
    async start(controller) {
      const send = (payload: unknown) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
      };

      // The browser is not told which backend served the request.
      send({ type: 'meta', model: servedSlug, conversationId });

      try {
        for await (const event of routeStream(model, messages, options as never)) {
          if (event.modelSlug && event.modelSlug !== servedSlug) {
            servedSlug = event.modelSlug;
            send({ type: 'meta', model: servedSlug, conversationId });
          }
          if (event.substituted) usedSubstitute = true;

          if (event.type === 'text' && (event.content || event.reasoning)) {
            const textChunk = event.content || event.reasoning || '';
            if (event.content) {
              answer += event.content;
              // The backend that served the text is not sent to the browser.
              send({ type: 'text', content: event.content });
            } else if (textChunk) {
              send({ type: 'reasoning', content: textChunk });
            }
          } else if (event.type === 'tool_call') {
            send({ type: 'tool_call', toolCalls: event.toolCalls });
          } else if (event.type === 'usage') {
            inputTokens = event.inputTokens ?? inputTokens;
            outputTokens = event.outputTokens ?? outputTokens;
            send({
              type: 'usage',
              inputTokens: event.inputTokens,
              outputTokens: event.outputTokens,
              totalTokens: event.totalTokens,
            });
          } else if (event.type === 'done') {
            if (event.provider) provider = event.provider;
            if (event.model) upstream = event.model;
            if (event.modelSlug) servedSlug = event.modelSlug;
          } else if (event.type === 'error') {
            failure = event.error || 'The request failed.';
            upstreamFailure = event.upstreamError || failure;
            send({ type: 'error', error: failure });
          }
        }
      } catch (err: unknown) {
        failure = (err as Error).message;
        upstreamFailure = failure;
        console.warn('[Playground] request failed:', failure);
        send({
          type: 'error',
          error: `Model "${servedSlug}" returned an error and could not complete the request.`,
        });
      }

      // The provider's numbers are authoritative. A provider that sends no
      // usage block would otherwise record zero, which makes the caller's
      // usage read as nothing when they spent something.
      const reported = inputTokens + outputTokens;
      const countedInput = reported > 0 ? inputTokens : estimate;
      const countedOutput = reported > 0 ? outputTokens : Math.ceil(answer.length / 4);
      const countedTotal = reported > 0 ? reported : countedInput + countedOutput;

      if (!failure) {
        send({
          type: 'done',
          model: servedSlug,
          conversationId,
          totalTokens: countedTotal,
        });
      }

      controller.close();

      // The model's answer is kept with the tokens it cost, so the
      // conversation can be read back and the usage can be explained.
      if (conversationId && answer) {
        await addMessage(userId, conversationId, {
          role: 'assistant',
          content: answer,
          model: servedSlug,
          inputTokens: countedInput,
          outputTokens: countedOutput,
          totalTokens: countedTotal,
          latencyMs: Date.now() - startedAt,
        });
      }

      await recordRequest({
        userId: session.userId,
        apiKeyId: null,
        modelSlug: servedSlug,
        provider,
        upstreamModel: upstream,
        status: failure ? 'FAILURE' : 'SUCCESS',
        statusCode: failure ? 502 : 200,
        latencyMs: Date.now() - startedAt,
        inputTokens: countedInput,
        outputTokens: countedOutput,
        totalTokens: countedTotal,
        fallbackTriggered: usedSubstitute,
        errorMessage: upstreamFailure ?? failure ?? undefined,
        endpoint: '/api/playground',
        conversationId: conversationId || null,
      });
    },
  });

  return new NextResponse(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
