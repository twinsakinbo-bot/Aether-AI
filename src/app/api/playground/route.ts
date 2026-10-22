import { NextRequest, NextResponse } from 'next/server';
import { resolveSession } from '@/lib/auth/session';
import { autoSelectModel, resolveModel, routeStream } from '@/lib/gateway/router';
import { checkQuota, estimateRequestTokens, planCanUsePaidModels, recordRequest } from '@/lib/gateway/usage';
import { resolvePlanId } from '@/lib/billing/plans';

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

  const model =
    requested === 'auto' || requested === 'aether-auto'
      ? await autoSelectModel({ prefersFree: plan === 'free' })
      : await resolveModel(requested);

  if (!model) {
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

  // The free plan reaches the free models only.
  if (!model.isFree && !planCanUsePaidModels(plan)) {
    return NextResponse.json(
      {
        error: `"${model.slug}" is a metered model. Upgrade the plan to try it.`,
        code: 'model_upgrade_required',
        requiredPlan: 'pro',
      },
      { status: 402 }
    );
  }

  const estimate = estimateRequestTokens(body.messages);
  const { allowed, quota } = await checkQuota(session.userId, plan, estimate);

  if (!allowed) {
    return NextResponse.json(
      {
        error: 'Your monthly token allowance is used up. Upgrade the plan to keep going.',
        code: 'insufficient_quota',
        quota,
      },
      { status: 402 }
    );
  }

  const messages = body.messages.map((m) => ({
    role: m.role as 'system' | 'user' | 'assistant',
    content: m.content,
  }));

  const options = {
    temperature: typeof body.temperature === 'number' ? body.temperature : undefined,
    maxTokens: typeof body.maxTokens === 'number' ? body.maxTokens : undefined,
  };

  const encoder = new TextEncoder();
  const startedAt = Date.now();
  let provider = model.providerName;
  let upstream = model.upstreamModel;
  let failure: string | null = null;

  const stream = new ReadableStream({
    async start(controller) {
      const send = (payload: unknown) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
      };

      // The browser is not told which backend served the request.
      send({ type: 'meta', model: model.slug });

      try {
        for await (const event of routeStream(model, messages, options as never)) {
          if (event.type === 'text' && event.content) {
            // The backend that served the text is not sent to the browser.
            send({ type: 'text', content: event.content });
          } else if (event.type === 'tool_call') {
            send({ type: 'tool_call', toolCalls: event.toolCalls });
          } else if (event.type === 'usage') {
            send({
              type: 'usage',
              inputTokens: event.inputTokens,
              outputTokens: event.outputTokens,
              totalTokens: event.totalTokens,
            });
          } else if (event.type === 'done') {
            if (event.provider) provider = event.provider;
            if (event.model) upstream = event.model;
            send({ type: 'done', model: model.slug });
          } else if (event.type === 'error') {
            failure = event.error || 'The request failed.';
            send({ type: 'error', error: failure });
          }
        }
      } catch (err: unknown) {
        failure = (err as Error).message;
        console.warn('[Playground] request failed:', failure);
        send({ type: 'error', error: 'The request could not be completed.' });
      } finally {
        controller.close();
      }

      await recordRequest({
        userId: session.userId,
        apiKeyId: null,
        modelSlug: model.slug,
        provider,
        upstreamModel: upstream,
        status: failure ? 'FAILURE' : 'SUCCESS',
        statusCode: failure ? 502 : 200,
        latencyMs: Date.now() - startedAt,
        errorMessage: failure ?? undefined,
        endpoint: '/api/playground',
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
