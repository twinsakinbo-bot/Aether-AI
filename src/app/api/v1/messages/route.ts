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
import { touchApiKey, parsePlanOverride } from '@/lib/gateway/keys';
import { resolvePlanId } from '@/lib/billing/plans';
import { checkRateLimit } from '@/lib/security/rate-limiter';
import { Message } from '@/lib/ai/types';
import { toOpenAIToolChoice } from '@/lib/ai/tool-schema';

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
  model?: unknown;
  messages?: unknown;
  system?: string | Array<{ type: 'text'; text?: string }>;
  max_tokens?: unknown;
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
  rawMessages: unknown[],
  system: MessagesRequestBody['system']
): { messages: Message[]; images: string[] } | null {
  const images: string[] = [];
  const out: Message[] = [];

  if (system !== undefined && system !== null) {
    if (typeof system === 'string') {
      if (system.trim()) out.push({ role: 'system', content: system });
    } else if (Array.isArray(system)) {
      const text = system
        .map((block) =>
          block && typeof block === 'object' && typeof (block as { text?: unknown }).text === 'string'
            ? (block as { text: string }).text
            : ''
        )
        .filter(Boolean)
        .join('\n');
      if (text.trim()) out.push({ role: 'system', content: text });
    } else {
      return null;
    }
  }

  for (const item of rawMessages) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return null;
    }
    const message = item as AnthropicMessage;
    if (message.role !== 'user' && message.role !== 'assistant') {
      return null;
    }

    if (typeof message.content === 'string') {
      out.push({ role: message.role, content: message.content });
      continue;
    }

    if (Array.isArray(message.content)) {
      const textParts: string[] = [];
      const toolCalls: NonNullable<Message['tool_calls']> = [];
      const toolResults: Array<{ tool_call_id: string; content: string }> = [];

      for (const block of message.content) {
        if (!block || typeof block !== 'object') continue;
        if (block.type === 'text' && typeof block.text === 'string') {
          textParts.push(block.text);
        } else if (block.type === 'image' && block.source && typeof block.source === 'object') {
          if (block.source.type === 'base64' && typeof block.source.data === 'string' && block.source.data) {
            const mediaType = typeof block.source.media_type === 'string' && block.source.media_type
              ? block.source.media_type
              : 'image/png';
            images.push(`data:${mediaType};base64,${block.source.data}`);
            textParts.push('[image attached]');
          } else if (block.source.type === 'url' && typeof block.source.url === 'string' && block.source.url) {
            images.push(block.source.url);
            textParts.push('[image attached]');
          }
        } else if (block.type === 'tool_use' && typeof block.name === 'string' && block.name.trim()) {
          toolCalls.push({
            id:
              typeof block.id === 'string' && block.id.trim()
                ? block.id
                : `toolu_${crypto.randomUUID().slice(0, 8)}`,
            type: 'function',
            function: {
              name: block.name.trim(),
              arguments: JSON.stringify(
                block.input && typeof block.input === 'object' ? block.input : {}
              ),
            },
          });
        } else if (block.type === 'tool_result' && typeof block.tool_use_id === 'string' && block.tool_use_id) {
          const resultText =
            typeof block.content === 'string'
              ? block.content
              : Array.isArray(block.content)
                ? block.content
                    .map((b) => (b && typeof b === 'object' && typeof b.text === 'string' ? b.text : ''))
                    .filter(Boolean)
                    .join('\n')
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
  const client = await authenticateGatewayClient(req);
  if (!client) {
    return errorResponse(
      'A valid gateway API key is required. Create one in your dashboard.',
      401,
      'authentication_error'
    );
  }

  const { planSlug: overridePlan, budgetTokens: keyBudget } = parsePlanOverride(client.planOverride);
  const plan = resolvePlanId(overridePlan || client.user.plan || 'free');

  const limits = await rateLimitsFor(plan);
  const rateKey = `gateway:${client.userId}`;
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
    const raw: unknown = await req.json();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return errorResponse('The request body must be a JSON object.', 400);
    }
    body = raw as MessagesRequestBody;
  } catch {
    return errorResponse('The request body is not valid JSON.', 400);
  }

  if (body.model !== undefined && typeof body.model !== 'string') {
    return errorResponse('`model` must be a string when provided.', 400);
  }

  if (
    typeof body.max_tokens !== 'number' ||
    !Number.isFinite(body.max_tokens) ||
    !Number.isInteger(body.max_tokens) ||
    body.max_tokens < 1
  ) {
    return errorResponse('`max_tokens` is required and must be a positive integer.', 400);
  }

  if (!body.messages || !Array.isArray(body.messages) || body.messages.length === 0) {
    return errorResponse('`messages` is required and must contain at least one message.', 400);
  }

  const normalised = normaliseMessages(body.messages, body.system);
  if (!normalised) {
    return errorResponse('`messages` and `system` must match the Anthropic Messages schema.', 400);
  }
  const { messages, images } = normalised;

  // Resolve the model. `auto` is supported here as well, because a client
  // that speaks Anthropic's format should not lose the gateway's routing.
  const requested = (typeof body.model === 'string' && body.model.trim() ? body.model : 'auto').trim();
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

  const estimateInput: Array<{ content?: unknown }> = [
    ...(body.system ? [{ content: body.system }] : []),
    ...(body.messages as Array<{ content?: unknown }>),
  ];
  const estimate = estimateRequestTokens(estimateInput);
  const { allowed, limit } = await checkQuota(client.userId, plan, estimate, {
    apiKeyId: client.id,
    keyBudgetTokens: keyBudget,
  });

  if (!allowed) {
    const message =
      limit === 'key_budget'
        ? `This API key has exceeded its monthly token budget (${keyBudget ? keyBudget.toLocaleString() : 'set'} tokens). Adjust or create a new key.`
        : limit === 'daily'
          ? "You have used today's token allowance for this plan. It resets at midnight UTC."
          : limit === 'signup'
            ? 'You have used the tokens your account was given when you signed up. Choose a plan to keep going.'
            : 'Your monthly token allowance for this plan is used up.';

    return NextResponse.json(
      {
        type: 'error',
        error: {
          type: limit === 'key_budget' ? 'key_budget_exceeded' : 'insufficient_quota',
          message,
        },
      },
      { status: 402 }
    );
  }

  const options = {
    temperature: typeof body.temperature === 'number' && Number.isFinite(body.temperature) ? body.temperature : undefined,
    topP: typeof body.top_p === 'number' && Number.isFinite(body.top_p) ? body.top_p : undefined,
    stop: Array.isArray(body.stop_sequences) ? body.stop_sequences : undefined,
    maxTokens: body.max_tokens,
    images: images.length > 0 ? images : undefined,
    tools: Array.isArray(body.tools) ? (body.tools as never[]) : undefined,
    toolChoice: toOpenAIToolChoice(body.tool_choice),
    signal: req.signal,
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
      wantsReasoning,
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
          const parsed: unknown = JSON.parse(tc.arguments || '{}');
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            parsedInput = parsed as Record<string, unknown>;
          }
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
    const status =
      typeof error.statusCode === 'number' && error.statusCode >= 400 && error.statusCode < 600
        ? error.statusCode
        : 502;

    await recordRequest({
      userId: client.userId,
      apiKeyId: client.id,
      modelSlug: model.slug,
      provider: model.providerName,
      upstreamModel: model.upstreamModel,
      status: 'FAILURE',
      statusCode: status,
      latencyMs,
      errorMessage: error.message,
      endpoint: '/api/v1/messages',
    });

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
  wantsReasoning,
}: {
  client: { id: string; userId: string };
  model: ResolvedModel;
  messages: Message[];
  options: Record<string, unknown>;
  estimate: number;
  substituted: boolean;
  wantsReasoning: boolean;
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

      let nextBlockIndex = 0;
      let openThinkingIndex: number | null = null;
      let openTextIndex: number | null = null;
      const toolBlockMap = new Map<number, number>();
      const openToolIndices = new Set<number>();

      const closeNonToolBlocks = () => {
        if (openThinkingIndex !== null) {
          sendEvent('content_block_stop', {
            type: 'content_block_stop',
            index: openThinkingIndex,
          });
          openThinkingIndex = null;
        }
        if (openTextIndex !== null) {
          sendEvent('content_block_stop', {
            type: 'content_block_stop',
            index: openTextIndex,
          });
          openTextIndex = null;
        }
      };

      const closeToolBlocks = () => {
        for (const idx of openToolIndices) {
          sendEvent('content_block_stop', {
            type: 'content_block_stop',
            index: idx,
          });
        }
        openToolIndices.clear();
        toolBlockMap.clear();
      };

      let sawAnyTool = false;

      try {
        for await (const event of routeStream(model, messages, options as never)) {
          if (event.modelSlug) servedModelSlug = event.modelSlug;
          if (event.substituted) usedSubstitute = true;

          if (event.type === 'text') {
            if (event.reasoning && wantsReasoning) {
              ensureMessageStart();
              closeToolBlocks();
              if (openTextIndex !== null) {
                sendEvent('content_block_stop', {
                  type: 'content_block_stop',
                  index: openTextIndex,
                });
                openTextIndex = null;
              }
              if (openThinkingIndex === null) {
                openThinkingIndex = nextBlockIndex++;
                sendEvent('content_block_start', {
                  type: 'content_block_start',
                  index: openThinkingIndex,
                  content_block: { type: 'thinking', thinking: '' },
                });
              }
              sendEvent('content_block_delta', {
                type: 'content_block_delta',
                index: openThinkingIndex,
                delta: { type: 'thinking_delta', thinking: event.reasoning },
              });
            }

            if (event.content) {
              ensureMessageStart();
              closeToolBlocks();
              if (openThinkingIndex !== null) {
                sendEvent('content_block_stop', {
                  type: 'content_block_stop',
                  index: openThinkingIndex,
                });
                openThinkingIndex = null;
              }
              if (openTextIndex === null) {
                openTextIndex = nextBlockIndex++;
                sendEvent('content_block_start', {
                  type: 'content_block_start',
                  index: openTextIndex,
                  content_block: { type: 'text', text: '' },
                });
              }

              answer += event.content;
              sendEvent('content_block_delta', {
                type: 'content_block_delta',
                index: openTextIndex,
                delta: { type: 'text_delta', text: event.content },
              });
            }
            continue;
          }

          if (event.type === 'tool_call' && event.toolCalls?.length) {
            ensureMessageStart();
            closeNonToolBlocks();

            for (const tc of event.toolCalls) {
              const upstreamIdx = tc.index ?? 0;
              let blockIdx = toolBlockMap.get(upstreamIdx);
              if (blockIdx === undefined && tc.function?.name) {
                blockIdx = nextBlockIndex++;
                toolBlockMap.set(upstreamIdx, blockIdx);
                openToolIndices.add(blockIdx);
                sawAnyTool = true;
                sendEvent('content_block_start', {
                  type: 'content_block_start',
                  index: blockIdx,
                  content_block: {
                    type: 'tool_use',
                    id: tc.id || `toolu_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
                    name: tc.function.name,
                    input: {},
                  },
                });
              }
              if (blockIdx !== undefined && tc.function?.arguments) {
                sendEvent('content_block_delta', {
                  type: 'content_block_delta',
                  index: blockIdx,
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
        closeNonToolBlocks();
        closeToolBlocks();

        const countedOutput = outputTokens > 0 ? outputTokens : Math.ceil(answer.length / 4);
        sendEvent('message_delta', {
          type: 'message_delta',
          delta: {
            stop_reason: sawAnyTool ? 'tool_use' : stopReason(finishReason),
            stop_sequence: null,
          },
          usage: { output_tokens: countedOutput },
        });
        sendEvent('message_stop', { type: 'message_stop' });
      }

      controller.close();

      const producedOutput = Boolean(answer) || sawAnyTool;
      const failedWithNoOutput = Boolean(failure) && !producedOutput && totalTokens === 0;
      const countedInput = failedWithNoOutput ? 0 : totalTokens > 0 ? inputTokens : estimate;
      const countedOutput = failedWithNoOutput
        ? 0
        : totalTokens > 0
          ? outputTokens
          : Math.ceil(answer.length / 4);
      const countedTotal = failedWithNoOutput
        ? 0
        : totalTokens > 0
          ? totalTokens
          : countedInput + countedOutput;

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
