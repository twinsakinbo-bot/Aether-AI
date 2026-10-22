import { NextRequest, NextResponse } from 'next/server';
import { authenticateGatewayClient } from '@/lib/gateway/auth';
import {
  autoSelectModel,
  resolveModel,
  routeGenerate,
  routeStream,
  ResolvedModel,
} from '@/lib/gateway/router';
import { checkQuota, estimateRequestTokens, planCanUsePaidModels, rateLimitsFor, recordRequest } from '@/lib/gateway/usage';
import { touchApiKey } from '@/lib/gateway/keys';
import { resolvePlanId } from '@/lib/billing/plans';
import { getClientIp, checkRateLimit } from '@/lib/security/rate-limiter';
import { Message } from '@/lib/ai/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * The gateway's chat completions endpoint.
 *
 * The wire format is OpenAI's, so a client only has to change its base URL
 * and its key. One Aether-specific addition rides along in the headers:
 *
 *   x-aether-substitute  "1" when a different model served it than was asked
 *
 * The response does not say which backend served the request. The backends
 * are the operator's business, and a client that knows them can route around
 * the gateway. The model id is the contract.
 *
 * The body is a superset of OpenAI's. `model` accepts a published id
 * (`aether-llama-3-3-70b`) or the literal `auto`, which lets the gateway pick
 * a model based on what the request contains.
 */

interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content?: string | Array<Record<string, unknown>> | null;
  name?: string;
  tool_call_id?: string;
  tool_calls?: Array<{
    id: string;
    type: 'function';
    function: { name: string; arguments: string };
  }>;
}

interface ChatRequestBody {
  model?: string;
  messages?: ChatMessage[];
  temperature?: number;
  max_tokens?: number;
  max_completion_tokens?: number;
  stream?: boolean;
  stop?: string | string[];
  tools?: unknown[];
  tool_choice?: unknown;
  reasoning_effort?: string;
}

/** Flattens OpenAI content parts into plain text plus any image URLs. */
function normaliseMessages(messages: ChatMessage[]): {
  messages: Message[];
  images: string[];
} {
  const images: string[] = [];
  const out: Message[] = [];

  for (const message of messages) {
    if (typeof message.content === 'string') {
      out.push({
        role: message.role,
        content: message.content,
        name: message.name,
        tool_call_id: message.tool_call_id,
        tool_calls: message.tool_calls,
      });
      continue;
    }

    if (Array.isArray(message.content)) {
      const textParts: string[] = [];
      for (const part of message.content) {
        if (part.type === 'text' && typeof part.text === 'string') {
          textParts.push(part.text);
        } else if (part.type === 'image_url') {
          const url = (part.image_url as { url?: string } | undefined)?.url;
          if (url) images.push(url);
        }
      }
      out.push({
        role: message.role,
        content: textParts.join('\n'),
        name: message.name,
        tool_call_id: message.tool_call_id,
        tool_calls: message.tool_calls,
      });
      continue;
    }

    out.push({
      role: message.role,
      content: '',
      name: message.name,
      tool_call_id: message.tool_call_id,
      tool_calls: message.tool_calls,
    });
  }

  return { messages: out, images };
}

/** OpenAI-shaped error body. */
function errorResponse(message: string, status: number, type = 'invalid_request_error', code?: string) {
  return NextResponse.json(
    { error: { message, type, ...(code ? { code } : {}) } },
    { status }
  );
}

export async function POST(req: NextRequest) {
  const clientIp = getClientIp(req as unknown as Parameters<typeof getClientIp>[0]);

  const client = await authenticateGatewayClient(req);
  if (!client) {
    return errorResponse(
      'A valid gateway API key is required. Create one in your dashboard.',
      401,
      'authentication_error',
      'invalid_api_key'
    );
  }

  const plan = resolvePlanId(client.planOverride || client.user.plan || 'free');

  // The rate limit belongs to the plan, and it is keyed on the key rather
  // than the address, so one account cannot reset its limit by changing
  // where the request appears to come from.
  const limits = await rateLimitsFor(plan);
  const rateKey = `gateway:${client.id}`;
  const rateLimit = checkRateLimit(rateKey, limits.requestsPerMinute, 60_000);

  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        error: {
          message: `Rate limit exceeded. Retry in ${rateLimit.resetSeconds} seconds.`,
          type: 'rate_limit_error',
          code: 'rate_limited',
        },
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

  let body: ChatRequestBody;
  try {
    body = (await req.json()) as ChatRequestBody;
  } catch {
    return errorResponse('The request body is not valid JSON.', 400);
  }

  if (!body.messages || !Array.isArray(body.messages) || body.messages.length === 0) {
    return errorResponse('`messages` is required and must contain at least one message.', 400);
  }

  const { messages, images } = normaliseMessages(body.messages);

  // Resolve the model. `auto` lets the gateway choose based on the request.
  const requested = (body.model || 'auto').trim();
  let model = null;
  let substituted = false;

  if (requested === 'auto' || requested === 'aether-auto') {
    model = await autoSelectModel({
      hasImages: images.length > 0,
      wantsReasoning: Boolean(body.reasoning_effort),
      prefersFree: plan === 'free',
    });
    substituted = true;
    if (!model) {
      return errorResponse(
        'No model is currently available. An operator needs to enable a provider.',
        503,
        'server_error',
        'no_model_available'
      );
    }
  } else {
    model = await resolveModel(requested);
    if (!model) {
      return errorResponse(
        `Unknown model "${requested}". Fetch the published list at GET /api/v1/models.`,
        404,
        'invalid_request_error',
        'model_not_found'
      );
    }
  }

  // A model that cannot answer a chat completion is not routable here, even
  // if it was published by hand. The catalogue only holds language models,
  // so this is a backstop rather than the primary filter.
  if (!model.capabilities.includes('chat')) {
    return errorResponse(
      `"${model.slug}" is not a chat model.`,
      400,
      'invalid_request_error',
      'not_a_chat_model'
    );
  }

  // The free plan reaches the free models. A paid model on the free plan
  // would spend the operator's money, so it is refused with the same code a
  // client already handles for an exhausted allowance.
  if (!model.isFree && !planCanUsePaidModels(plan)) {
    return NextResponse.json(
      {
        error: {
          message: `"${model.slug}" is a metered model. Upgrade the plan to call it.`,
          type: 'insufficient_quota',
          code: 'model_upgrade_required',
        },
        model: model.slug,
        required_plan: 'pro',
      },
      { status: 402 }
    );
  }

  // Enforce the plan's token ceiling before spending anything.
  const estimate = estimateRequestTokens(body.messages as Array<{ content?: unknown }>);
  const { allowed, quota } = await checkQuota(client.userId, plan, estimate);

  if (!allowed) {
    return NextResponse.json(
      {
        error: {
          message:
            quota.remainingTokens !== null && quota.remainingTokens <= 0
              ? 'Your monthly token allowance for this plan is used up.'
              : 'This request would exceed your monthly token allowance.',
          type: 'insufficient_quota',
          code: 'insufficient_quota',
        },
        usage: {
          plan: quota.planSlug,
          monthly_tokens: quota.monthlyTokens,
          used_tokens: quota.usedTokens,
          remaining_tokens: quota.remainingTokens,
        },
      },
      { status: 402 }
    );
  }

  const options = {
    temperature: typeof body.temperature === 'number' ? body.temperature : undefined,
    maxTokens:
      typeof body.max_completion_tokens === 'number'
        ? body.max_completion_tokens
        : typeof body.max_tokens === 'number'
          ? body.max_tokens
          : undefined,
    images: images.length > 0 ? images : undefined,
    systemPrompt: messages.find((m) => m.role === 'system')?.content,
    tools: Array.isArray(body.tools) ? (body.tools as never[]) : undefined,
  };

  await touchApiKey(client.id);

  if (body.stream) {
    return streamResponse({
      req,
      client,
      model,
      messages,
      options,
      plan,
      substituted,
    });
  }

  const startedAt = Date.now();

  try {
    const outcome = await routeGenerate(model, messages, options);
    const latencyMs = Date.now() - startedAt;
    const usage = outcome.response.usage || {};

    await recordRequest({
      userId: client.userId,
      apiKeyId: client.id,
      modelSlug: model.slug,
      provider: outcome.provider,
      upstreamModel: outcome.model,
      status: 'SUCCESS',
      statusCode: 200,
      latencyMs,
      inputTokens: usage.inputTokens ?? 0,
      outputTokens: usage.outputTokens ?? 0,
      totalTokens: usage.totalTokens ?? 0,
      fallbackTriggered: outcome.substitute,
      endpoint: '/api/v1/chat/completions',
    });

    return NextResponse.json(
      {
        id: `aether-${crypto.randomUUID()}`,
        object: 'chat.completion',
        created: Math.floor(Date.now() / 1000),
        model: model.slug,
        choices: [
          {
            index: 0,
            message: {
              role: 'assistant',
              content: outcome.response.content,
              ...(outcome.response.toolCalls?.length
                ? {
                    tool_calls: outcome.response.toolCalls.map((tc) => ({
                      id: `call_${crypto.randomUUID().slice(0, 8)}`,
                      type: 'function',
                      function: { name: tc.name, arguments: tc.arguments },
                    })),
                  }
                : {}),
            },
            finish_reason: outcome.response.finishReason || 'stop',
          },
        ],
        usage: {
          prompt_tokens: usage.inputTokens ?? 0,
          completion_tokens: usage.outputTokens ?? 0,
          total_tokens: usage.totalTokens ?? 0,
        },
      },
      {
        headers: {
          // The substitute flag is worth sending: it tells a caller that a
          // different model answered than the one they asked for. The backend
          // that served it is not, because the backends are ours and a
          // catalogue that names them is a catalogue that tells a competitor
          // where to buy.
          'x-aether-substitute': outcome.substitute ? '1' : '0',
        },
      }
    );
  } catch (err: unknown) {
    const error = err as Error & { statusCode?: number };
    const latencyMs = Date.now() - startedAt;

    // The provider's error text can carry the request payload, the upstream
    // model id, and sometimes credential fragments. It is recorded for the
    // operator and logged, but it is not what the caller gets.
    console.warn(
      `[Gateway] ${model.slug} failed via ${model.providerName}: ${error.message}`
    );

    await recordRequest({
      userId: client.userId,
      apiKeyId: client.id,
      modelSlug: model.slug,
      provider: model.providerName,
      upstreamModel: model.upstreamModel,
      status: 'FAILURE',
      statusCode: error.statusCode,
      latencyMs,
      errorMessage: error.message,
      endpoint: '/api/v1/chat/completions',
    });

    return errorResponse(
      'The request could not be completed. The model provider did not return an answer.',
      502,
      'server_error',
      'upstream_error'
    );
  }
}

/** Streams an OpenAI-shaped SSE response. */
function streamResponse({
  req,
  client,
  model,
  messages,
  options,
  plan,
  substituted,
}: {
  req: NextRequest;
  client: { id: string; userId: string };
  model: ResolvedModel;
  messages: Message[];
  options: Record<string, unknown>;
  plan: string;
  substituted: boolean;
}) {
  const encoder = new TextEncoder();
  const startedAt = Date.now();
  const completionId = `aether-${crypto.randomUUID()}`;

  let providerName = model.providerName;
  let upstreamModel = model.upstreamModel;
  let usedSubstitute = substituted;
  let inputTokens = 0;
  let outputTokens = 0;
  let totalTokens = 0;
  let failure: string | null = null;
  let statusCode: number | undefined;

  const stream = new ReadableStream({
    async start(controller) {
      const send = (payload: unknown) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
      };

      const chunk = (delta: Record<string, unknown>, finishReason: string | null = null) => ({
        id: completionId,
        object: 'chat.completion.chunk',
        created: Math.floor(Date.now() / 1000),
        model: model.slug,
        choices: [{ index: 0, delta, finish_reason: finishReason }],
      });

      try {
        for await (const event of routeStream(model, messages, options as never)) {
          if (event.type === 'text' && event.content) {
            if (event.substituted) usedSubstitute = true;
            send(chunk({ content: event.content }));
            continue;
          }

          if (event.type === 'tool_call' && event.toolCalls?.length) {
            const deltas = event.toolCalls.map((tc) => ({
              index: tc.index,
              id: tc.id,
              type: 'function',
              function: { name: tc.function?.name, arguments: tc.function?.arguments },
            }));
            send(chunk({ tool_calls: deltas }));
            continue;
          }

          if (event.type === 'done') {
            if (event.provider) providerName = event.provider;
            if (event.model) upstreamModel = event.model;
            if (event.substituted) usedSubstitute = true;
            if (event.finishReason) send(chunk({}, event.finishReason));
            continue;
          }

          if (event.type === 'usage') {
            // The provider's token counts. A streamed request is metered on
            // these, the same way an unstreamed one is.
            inputTokens = event.inputTokens ?? inputTokens;
            outputTokens = event.outputTokens ?? outputTokens;
            totalTokens = event.totalTokens ?? totalTokens;
            continue;
          }

          if (event.type === 'error') {
            failure = event.error || 'The request failed.';
            break;
          }
        }
      } catch (err: unknown) {
        const error = err as Error & { statusCode?: number };
        failure = error.message;
        statusCode = error.statusCode;
      }

      if (!failure) {
        send(chunk({}, 'stop'));
      }

      // The usage block, mirroring the non-streaming response.
      //
      // The usage block, and whether a different model answered than the one
      // that was asked for. The backend that served it is not here, because
      // the backends are ours and a client that knows them can route around
      // us.
      send({
        id: completionId,
        object: 'chat.completion.chunk',
        created: Math.floor(Date.now() / 1000),
        model: model.slug,
        choices: [],
        usage: {
          prompt_tokens: inputTokens,
          completion_tokens: outputTokens,
          total_tokens: totalTokens,
        },
        aether: {
          substitute: usedSubstitute,
        },
      });

      controller.enqueue(encoder.encode('data: [DONE]\n\n'));
      controller.close();

      const latencyMs = Date.now() - startedAt;

      await recordRequest({
        userId: client.userId,
        apiKeyId: client.id,
        modelSlug: model.slug,
        provider: providerName,
        upstreamModel,
        status: failure ? 'FAILURE' : 'SUCCESS',
        statusCode: failure ? statusCode ?? 502 : 200,
        latencyMs,
        inputTokens,
        outputTokens,
        totalTokens,
        fallbackTriggered: usedSubstitute,
        errorMessage: failure ?? undefined,
        endpoint: '/api/v1/chat/completions',
      });
    },
  });

  return new NextResponse(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'x-aether-substitute': usedSubstitute ? '1' : '0',
      'x-aether-plan': plan,
    },
  });
}
