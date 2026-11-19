import { NextRequest, NextResponse } from 'next/server';
import { authenticateGatewayClient } from '@/lib/gateway/auth';
import {
  autoSelectModel,
  findModel,
  isAutoModelSlug,
  resolveModel,
  routeGenerate,
  routeStream,
  ResolvedModel,
} from '@/lib/gateway/router';
import { checkQuota, estimateRequestTokens, planCanUsePaidModels, rateLimitsFor, recordRequest, userHasWalletBalance } from '@/lib/gateway/usage';
import { touchApiKey } from '@/lib/gateway/keys';
import { resolvePlanId } from '@/lib/billing/plans';
import { getClientIp, checkRateLimit } from '@/lib/security/rate-limiter';
import { Message } from '@/lib/ai/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * The gateway's Anthropic Messages endpoint.
 *
 * The wire format is Anthropic's /v1/messages, so a client that already
 * speaks to Claude can point its base URL at the gateway without rewriting
 * its code. Internally the request is translated into the gateway's own
 * format and routed with the same failover, metering, and rate limits as
 * chat completions. The answer is translated back into Anthropic's shape.
 *
 * Anthropic error bodies carry `type` and `error` at the top level, so an
 * error reads `{"type": "error", "error": {...}}`.
 */

interface AnthropicContentBlock {
  type: 'text' | 'image' | 'tool_use' | 'tool_result';
  text?: string;
  id?: string;
  name?: string;
  input?: Record<string, unknown>;
  tool_use_id?: string;
  content?: string | Array<{ type: string; text?: string }>;
  source?: {
    type: 'base64' | 'url';
    media_type: string;
    data?: string;
    url?: string;
  };
}

interface AnthropicMessage {
  role: 'user' | 'assistant';
  content?: string | AnthropicContentBlock[];
}

interface MessagesRequestBody {
  model?: string;
  messages?: AnthropicMessage[];
  system?: string | Array<{ type: 'text'; text: string }>;
  max_tokens?: number;
  temperature?: number;
  top_p?: number;
  stop_sequences?: string[];
  tools?: unknown[];
  tool_choice?: unknown;
  thinking?: unknown;
  stream?: boolean;
}

/** Anthropic-shaped error body. */
function errorResponse(message: string, status: number, type = 'invalid_request_error') {
  return NextResponse.json(
    { type: 'error', error: { type, message } },
    { status }
  );
}

/** Translates Anthropic content blocks into the gateway's message shape. */
function normaliseMessages(
  messages: AnthropicMessage[],
  system: MessagesRequestBody['system']
): { messages: Message[]; images: string[] } {
  const images: string[] = [];
  const out: Message[] = [];

  if (system) {
    const text = typeof system === 'string'
      ? system
      : system.map((block) => block.text).join('\n');
    if (text.trim()) out.push({ role: 'system', content: text });
  }

  for (const message of messages) {
    if (typeof message.content === 'string') {
      out.push({ role: message.role, content: message.content });
      continue;
    }

    if (Array.isArray(message.content)) {
      const textParts: string[] = [];
      const toolCalls: NonNullable<Message['tool_calls']> = [];
      const toolResults: Array<{ tool_call_id: string; content: string }> = [];

      for (const block of message.content) {
        if (block.type === 'text' && typeof block.text === 'string') {
          textParts.push(block.text);
        } else if (block.type === 'image' && block.source) {
          if (block.source.type === 'base64' && block.source.data) {
            images.push(`data:${block.source.media_type};base64,${block.source.data}`);
            textParts.push('[image attached]');
          } else if (block.source.type === 'url' && block.source.url) {
            images.push(block.source.url);
            textParts.push('[image attached]');
          }
        } else if (block.type === 'tool_use' && block.name) {
          toolCalls.push({
            id: block.id || `toolu_${crypto.randomUUID().slice(0, 8)}`,
            type: 'function',
            function: {
              name: block.name,
              arguments: JSON.stringify(block.input || {}),
            },
          });
        } else if (block.type === 'tool_result' && block.tool_use_id) {
          const resultText =
            typeof block.content === 'string'
              ? block.content
              : Array.isArray(block.content)
                ? block.content.map((b) => b.text || '').join('\n')
                : '';
          toolResults.push({ tool_call_id: block.tool_use_id, content: resultText });
        }
      }

      if (textParts.length > 0 || toolCalls.length > 0 || toolResults.length === 0) {
        out.push({
          role: message.role,
          content: textParts.join('\n'),
          ...(toolCalls.length > 0 ? { tool_calls: toolCalls } : {}),
        });
      }

      for (const tr of toolResults) {
        out.push({
          role: 'tool',
          tool_call_id: tr.tool_call_id,
          content: tr.content,
        });
      }
      continue;
    }

    out.push({ role: message.role, content: '' });
  }

  return { messages: out, images };
}

/** Maps a gateway finish reason onto Anthropic's stop_reason. */
function stopReason(finishReason: string | undefined): string {
  switch (finishReason) {
    case 'length':
      return 'max_tokens';
    case 'tool_calls':
      return 'tool_use';
    case 'content_filter':
      return 'refusal';
    default:
      return 'end_turn';
  }
}

export async function POST(req: NextRequest) {
  const clientIp = getClientIp(req as unknown as Parameters<typeof getClientIp>[0]);
  void clientIp;

  const client = await authenticateGatewayClient(req);
  if (!client) {
    return errorResponse(
      'A valid gateway API key is required. Create one in your dashboard.',
      401,
      'authentication_error'
    );
  }

  const plan = resolvePlanId(client.planOverride || client.user.plan || 'free');

  const limits = await rateLimitsFor(plan);
  const rateKey = `messages:${client.id}`;
  const rateLimit = checkRateLimit(rateKey, limits.requestsPerMinute, 60_000);

  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        type: 'error',
        error: {
          type: 'rate_limit_error',
          message: `Rate limit exceeded. Retry in ${rateLimit.resetSeconds} seconds.`,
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

  let body: MessagesRequestBody;
  try {
    body = (await req.json()) as MessagesRequestBody;
  } catch {
    return errorResponse('The request body is not valid JSON.', 400);
  }

  if (!body.max_tokens || typeof body.max_tokens !== 'number') {
    return errorResponse('`max_tokens` is required and must be a number.', 400);
  }

  if (!body.messages || !Array.isArray(body.messages) || body.messages.length === 0) {
    return errorResponse('`messages` is required and must contain at least one message.', 400);
  }

  const { messages, images } = normaliseMessages(body.messages, body.system);

  // Resolve the model. `auto` is supported here as well, because a client
  // that speaks Anthropic's format should not lose the gateway's routing.
  const requested = (body.model || 'auto').trim();
  const isAuto = isAutoModelSlug(requested);
  const needsTools = Array.isArray(body.tools) && body.tools.length > 0;
  const wantsReasoning = Boolean(body.thinking);
  const canUsePaid = planCanUsePaidModels(plan) || (await userHasWalletBalance(client.userId));
  let model: ResolvedModel | null = null;
  const substituted = false;

  if (isAuto) {
    model = await autoSelectModel({
      hasImages: images.length > 0,
      wantsReasoning,
      needsTools,
      prefersFree: plan === 'free',
    });
    if (!model && plan === 'free' && canUsePaid) {
      model = await autoSelectModel({
        hasImages: images.length > 0,
        wantsReasoning,
        needsTools,
        prefersFree: false,
      });
    }
    if (!model) {
      return errorResponse(
        'No model is currently available. An operator needs to enable a provider.',
        503,
        'api_error'
      );
    }
  } else {
    model = await resolveModel(requested);
    if (!model) {
      const known = await findModel(requested);
      if (known) {
        return errorResponse(
          `Model "${requested}" is not currently available. Fetch the published list at GET /api/v1/models.`,
          404
        );
      }
      return errorResponse(
        `Unknown model "${requested}". Fetch the published list at GET /api/v1/models.`,
        404
      );
    }
  }

  if (!model.capabilities.includes('chat')) {
    return errorResponse(`"${model.slug}" is not a chat model.`, 400);
  }

  if (!model.isFree && !canUsePaid) {
    return NextResponse.json(
      {
        type: 'error',
        error: {
          type: 'invalid_request_error',
          message: `"${model.slug}" is a metered model. Upgrade the plan or use wallet credits to call it.`,
        },
      },
      { status: 402 }
    );
  }

  const estimate = estimateRequestTokens(body.messages as Array<{ content?: unknown }>);
  const { allowed, quota, limit } = await checkQuota(client.userId, plan, estimate);

  if (!allowed) {
    const message =
      limit === 'daily'
        ? "You have used today's token allowance for this plan. It resets at midnight UTC."
        : limit === 'signup'
          ? 'You have used the tokens your account was given when you signed up. Choose a plan to keep going.'
          : 'Your monthly token allowance for this plan is used up.';

    return NextResponse.json(
      {
        type: 'error',
        error: { type: 'insufficient_quota', message },
      },
      { status: 402 }
    );
  }

  const options = {
    temperature: typeof body.temperature === 'number' ? body.temperature : undefined,
    topP: typeof body.top_p === 'number' ? body.top_p : undefined,
    stop: Array.isArray(body.stop_sequences) ? body.stop_sequences : undefined,
    maxTokens: body.max_tokens,
    images: images.length > 0 ? images : undefined,
    tools: Array.isArray(body.tools) ? (body.tools as never[]) : undefined,
    toolChoice: body.tool_choice,
    allowSubstitute: isAuto,
    prefersFree: !canUsePaid,
    wantsReasoning,
    needsTools,
  };

  void touchApiKey(client.id);

  if (body.stream) {
    return streamAnthropicMessages({
      client,
      model,
      messages,
      options,
      estimate,
      substituted,
    });
  }

  const startedAt = Date.now();

  try {
    const outcome = await routeGenerate(model, messages, options);
    const latencyMs = Date.now() - startedAt;
    const usage = outcome.response.usage || {};
    const servedSlug = outcome.modelSlug || model.slug;

    await recordRequest({
      userId: client.userId,
      apiKeyId: client.id,
      modelSlug: servedSlug,
      provider: outcome.provider,
      upstreamModel: outcome.model,
      status: 'SUCCESS',
      statusCode: 200,
      latencyMs,
      inputTokens: usage.inputTokens ?? 0,
      outputTokens: usage.outputTokens ?? 0,
      totalTokens: usage.totalTokens ?? 0,
      fallbackTriggered: outcome.substitute,
      endpoint: '/api/v1/messages',
    });

    const contentBlocks: Array<Record<string, unknown>> = [];
    if (outcome.response.content) {
      contentBlocks.push({
        type: 'text',
        text: outcome.response.content,
      });
    }
    if (outcome.response.toolCalls?.length) {
      for (const tc of outcome.response.toolCalls) {
        let parsedInput: Record<string, unknown> = {};
        try {
          parsedInput = JSON.parse(tc.arguments || '{}');
        } catch {
          parsedInput = {};
        }
        contentBlocks.push({
          type: 'tool_use',
          id: `toolu_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
          name: tc.name,
          input: parsedInput,
        });
      }
    }
    if (contentBlocks.length === 0) {
      contentBlocks.push({ type: 'text', text: '' });
    }

    return NextResponse.json(
      {
        id: `msg_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
        type: 'message',
        role: 'assistant',
        model: servedSlug,
        content: contentBlocks,
        stop_reason: outcome.response.toolCalls?.length
          ? 'tool_use'
          : stopReason(outcome.response.finishReason),
        stop_sequence: null,
        usage: {
          input_tokens: usage.inputTokens ?? 0,
          output_tokens: usage.outputTokens ?? 0,
        },
      },
      {
        headers: {
          'x-aether-model': servedSlug,
          'x-aether-substitute': outcome.substitute ? '1' : '0',
        },
      }
    );
  } catch (err: unknown) {
    const error = err as Error & { statusCode?: number };
    const latencyMs = Date.now() - startedAt;

    await recordRequest({
      userId: client.userId,
      apiKeyId: client.id,
      modelSlug: model.slug,
      provider: model.providerName,
      upstreamModel: model.upstreamModel,
      status: 'FAILURE',
      statusCode: 502,
      latencyMs,
      errorMessage: error.message,
      endpoint: '/api/v1/messages',
    });

    const status = typeof error.statusCode === 'number' && error.statusCode >= 400 && error.statusCode < 600
      ? error.statusCode
      : 502;

    return errorResponse(
      `Model "${model.slug}" returned an error (HTTP ${status}) and could not complete the request.`,
      status,
      'api_error'
    );
  }
}

function streamAnthropicMessages({
  client,
  model,
  messages,
  options,
  estimate,
  substituted,
}: {
  client: { id: string; userId: string };
  model: ResolvedModel;
  messages: Message[];
  options: Record<string, unknown>;
  estimate: number;
  substituted: boolean;
}) {
  const encoder = new TextEncoder();
  const startedAt = Date.now();
  const messageId = `msg_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;

  let providerName = model.providerName;
  let upstreamModel = model.upstreamModel;
  let servedModelSlug = model.slug;
  let usedSubstitute = substituted;
  let inputTokens = estimate;
  let outputTokens = 0;
  let totalTokens = 0;
  let answer = '';
  let finishReason: string | undefined;
  let failure: string | null = null;
  let upstreamFailure: string | null = null;
  let statusCode: number | undefined;

  const stream = new ReadableStream({
    async start(controller) {
      const sendEvent = (event: string, data: unknown) => {
        controller.enqueue(
          encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
        );
      };

      let messageStarted = false;
      const ensureMessageStart = () => {
        if (messageStarted) return;
        messageStarted = true;
        sendEvent('message_start', {
          type: 'message_start',
          message: {
            id: messageId,
            type: 'message',
            role: 'assistant',
            model: servedModelSlug,
            content: [],
            stop_reason: null,
            stop_sequence: null,
            usage: { input_tokens: estimate, output_tokens: 0 },
          },
        });
      };

      let textBlockStarted = false;
      let blockIndex = 0;
      const startedToolIndices = new Set<number>();

      try {
        for await (const event of routeStream(model, messages, options as never)) {
          if (event.modelSlug) servedModelSlug = event.modelSlug;
          if (event.substituted) usedSubstitute = true;

          if (event.type === 'text') {
            const textChunk = event.content || event.reasoning || '';
            if (!textChunk) continue;

            ensureMessageStart();

            if (!textBlockStarted) {
              textBlockStarted = true;
              sendEvent('content_block_start', {
                type: 'content_block_start',
                index: blockIndex,
                content_block: { type: 'text', text: '' },
              });
            }

            answer += textChunk;
            sendEvent('content_block_delta', {
              type: 'content_block_delta',
              index: blockIndex,
              delta: { type: 'text_delta', text: textChunk },
            });
            continue;
          }

          if (event.type === 'tool_call' && event.toolCalls?.length) {
            ensureMessageStart();

            if (textBlockStarted) {
              sendEvent('content_block_stop', {
                type: 'content_block_stop',
                index: blockIndex,
              });
              textBlockStarted = false;
              blockIndex += 1;
            }

            for (const tc of event.toolCalls) {
              const idx = blockIndex + (tc.index ?? 0);
              if (!startedToolIndices.has(idx) && tc.function?.name) {
                startedToolIndices.add(idx);
                sendEvent('content_block_start', {
                  type: 'content_block_start',
                  index: idx,
                  content_block: {
                    type: 'tool_use',
                    id: tc.id || `toolu_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
                    name: tc.function.name,
                    input: {},
                  },
                });
              }
              if (tc.function?.arguments) {
                sendEvent('content_block_delta', {
                  type: 'content_block_delta',
                  index: idx,
                  delta: {
                    type: 'input_json_delta',
                    partial_json: tc.function.arguments,
                  },
                });
              }
            }
            continue;
          }

          if (event.type === 'usage') {
            inputTokens = event.inputTokens ?? inputTokens;
            outputTokens = event.outputTokens ?? outputTokens;
            totalTokens = event.totalTokens ?? totalTokens;
            continue;
          }

          if (event.type === 'done') {
            if (event.provider) providerName = event.provider;
            if (event.model) upstreamModel = event.model;
            if (event.modelSlug) servedModelSlug = event.modelSlug;
            if (event.substituted) usedSubstitute = true;
            if (event.finishReason) finishReason = event.finishReason;
            continue;
          }

          if (event.type === 'error') {
            failure = event.error || 'The request failed.';
            upstreamFailure = event.upstreamError || failure;
            statusCode = event.statusCode;
            break;
          }
        }
      } catch (err: unknown) {
        const error = err as Error & { statusCode?: number };
        failure = 'The request could not be completed.';
        upstreamFailure = error.message;
        statusCode = error.statusCode;
      }

      if (failure) {
        sendEvent('error', {
          type: 'error',
          error: { type: 'api_error', message: failure },
        });
      } else {
        ensureMessageStart();
        if (textBlockStarted) {
          sendEvent('content_block_stop', {
            type: 'content_block_stop',
            index: blockIndex,
          });
        }
        for (const idx of startedToolIndices) {
          sendEvent('content_block_stop', {
            type: 'content_block_stop',
            index: idx,
          });
        }

        const countedOutput = outputTokens > 0 ? outputTokens : Math.ceil(answer.length / 4);
        sendEvent('message_delta', {
          type: 'message_delta',
          delta: {
            stop_reason:
              startedToolIndices.size > 0 ? 'tool_use' : stopReason(finishReason),
            stop_sequence: null,
          },
          usage: { output_tokens: countedOutput },
        });
        sendEvent('message_stop', { type: 'message_stop' });
      }

      controller.close();

      const countedInput = totalTokens > 0 ? inputTokens : estimate;
      const countedOutput = totalTokens > 0 ? outputTokens : Math.ceil(answer.length / 4);
      const countedTotal = totalTokens > 0 ? totalTokens : countedInput + countedOutput;

      await recordRequest({
        userId: client.userId,
        apiKeyId: client.id,
        modelSlug: servedModelSlug,
        provider: providerName,
        upstreamModel,
        status: failure ? 'FAILURE' : 'SUCCESS',
        statusCode: failure ? statusCode ?? 502 : 200,
        latencyMs: Date.now() - startedAt,
        inputTokens: countedInput,
        outputTokens: countedOutput,
        totalTokens: countedTotal,
        fallbackTriggered: usedSubstitute,
        errorMessage: upstreamFailure ?? failure ?? undefined,
        endpoint: '/api/v1/messages',
      });
    },
  });

  return new NextResponse(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'x-aether-model': model.slug,
      'x-aether-substitute': usedSubstitute ? '1' : '0',
    },
  });
}
