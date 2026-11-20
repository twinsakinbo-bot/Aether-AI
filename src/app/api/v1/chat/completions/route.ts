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
import { Message, AIResponse } from '@/lib/ai/types';
import {
  buildPromptFingerprint,
  isCacheableRequest,
  getCachedPromptResponse,
  storeCachedPromptResponse,
} from '@/lib/gateway/prompt-cache';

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
  role: 'system' | 'developer' | 'user' | 'assistant' | 'tool';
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
  model?: unknown;
  messages?: unknown;
  temperature?: number;
  top_p?: number;
  max_tokens?: number;
  max_completion_tokens?: number;
  stream?: boolean;
  stop?: string | string[];
  response_format?: unknown;
  tools?: unknown[];
  tool_choice?: unknown;
  parallel_tool_calls?: boolean;
  reasoning_effort?: string;
  cache?: boolean;
}

const VALID_ROLES = new Set(['system', 'developer', 'user', 'assistant', 'tool']);

/** Flattens OpenAI content parts into plain text plus any image URLs. */
function normaliseMessages(rawMessages: unknown[]): {
  messages: Message[];
  images: string[];
} | null {
  const images: string[] = [];
  const out: Message[] = [];

  for (const item of rawMessages) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return null;
    }
    const message = item as ChatMessage;
    if (typeof message.role !== 'string' || !VALID_ROLES.has(message.role)) {
      return null;
    }
    const role = message.role === 'developer' ? 'system' : message.role;
    const name = typeof message.name === 'string' ? message.name : undefined;
    const toolCallId = typeof message.tool_call_id === 'string' ? message.tool_call_id : undefined;
    const toolCalls = Array.isArray(message.tool_calls) ? message.tool_calls : undefined;

    if (typeof message.content === 'string') {
      out.push({
        role,
        content: message.content,
        name,
        tool_call_id: toolCallId,
        tool_calls: toolCalls,
      });
      continue;
    }

    if (Array.isArray(message.content)) {
      const textParts: string[] = [];
      for (const part of message.content) {
        if (!part || typeof part !== 'object') continue;
        if (part.type === 'text' && typeof part.text === 'string') {
          textParts.push(part.text);
        } else if (part.type === 'image_url') {
          const url = (part.image_url as { url?: string } | undefined)?.url;
          if (typeof url === 'string' && url.trim()) images.push(url);
        }
      }
      out.push({
        role,
        content: textParts.join('\n'),
        name,
        tool_call_id: toolCallId,
        tool_calls: toolCalls,
      });
      continue;
    }

    out.push({
      role,
      content: '',
      name,
      tool_call_id: toolCallId,
      tool_calls: toolCalls,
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
  const client = await authenticateGatewayClient(req);
  if (!client) {
    return errorResponse(
      'A valid gateway API key is required. Create one in your dashboard.',
      401,
      'authentication_error',
      'invalid_api_key'
    );
  }

  const { planSlug: overridePlan, budgetTokens: keyBudget } = parsePlanOverride(client.planOverride);
  const plan = resolvePlanId(overridePlan || client.user.plan || 'free');

  // The rate limit belongs to the plan and is keyed on the account rather than
  // an individual key or IP, so creating extra keys cannot multiply RPM.
  const limits = await rateLimitsFor(plan);
  const rateKey = `gateway:${client.userId}`;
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
    const raw: unknown = await req.json();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return errorResponse('The request body must be a JSON object.', 400);
    }
    body = raw as ChatRequestBody;
  } catch {
    return errorResponse('The request body is not valid JSON.', 400);
  }

  if (body.model !== undefined && typeof body.model !== 'string') {
    return errorResponse('`model` must be a string when provided.', 400);
  }

  if (!body.messages || !Array.isArray(body.messages) || body.messages.length === 0) {
    return errorResponse('`messages` is required and must contain at least one message.', 400);
  }

  const normalised = normaliseMessages(body.messages);
  if (!normalised) {
    return errorResponse('Each entry in `messages` must be an object with a valid `role`.', 400);
  }
  const { messages, images } = normalised;

  // Resolve the model. `auto` lets the gateway choose based on the request.
  const requested = (typeof body.model === 'string' && body.model.trim() ? body.model : 'auto').trim();
  const isAuto = isAutoModelSlug(requested);
  const needsTools = Array.isArray(body.tools) && body.tools.length > 0;
  const wantsReasoning = Boolean(body.reasoning_effort);
  const canUsePaid = planCanUsePaidModels(plan) || (await userHasWalletBalance(client.userId));
  let model = null;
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
        'server_error',
        'no_model_available'
      );
    }
  } else {
    model = await resolveModel(requested);
    if (!model) {
      // A model the gateway published and then took out of rotation is a
      // different thing from one it never had. The first is worth retrying.
      const known = await findModel(requested);
      if (known) {
        return errorResponse(
          `Model "${requested}" is not currently available. Fetch the published list at GET /api/v1/models.`,
          404,
          'invalid_request_error',
          'model_not_found'
        );
      }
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
  // would spend the operator's money, so it is refused unless the user has
  // topped up their wallet balance.
  if (!model.isFree && !canUsePaid) {
    return NextResponse.json(
      {
        error: {
          message: `"${model.slug}" is a metered model. Upgrade the plan or top up your wallet to call it.`,
          type: 'insufficient_quota',
          code: 'model_upgrade_required',
        },
        model: model.slug,
        required_plan: 'pro',
      },
      { status: 402 }
    );
  }

  // Enforce the plan's token ceiling and any key-level budget before spending anything.
  const estimate = estimateRequestTokens(body.messages as Array<{ content?: unknown }>);
  const { allowed, quota, limit } = await checkQuota(client.userId, plan, estimate, {
    apiKeyId: client.id,
    keyBudgetTokens: keyBudget,
  });

  if (!allowed) {
    // Which ceiling was hit decides what the caller is told. A monthly
    // allowance, daily ceiling, or key-level spending budget are different problems.
    const message =
      limit === 'key_budget'
        ? `This API key has exceeded its monthly token budget (${keyBudget ? keyBudget.toLocaleString() : 'set'} tokens). Adjust or create a new key.`
        : limit === 'daily'
          ? 'You have used today\'s token allowance for this plan. It resets at midnight UTC.'
          : limit === 'signup'
            ? 'You have used the tokens your account was given when you signed up. Choose a plan to keep going.'
            : quota.remainingTokens !== null && quota.remainingTokens <= 0
              ? 'Your monthly token allowance for this plan is used up.'
              : 'This request would exceed your monthly token allowance.';

    return NextResponse.json(
      {
        error: {
          message,
          type: 'insufficient_quota',
          code: limit === 'key_budget' ? 'key_budget_exceeded' : 'insufficient_quota',
          limit: limit ?? 'monthly',
        },
        usage: {
          plan: quota.planSlug,
          monthly_tokens: quota.monthlyTokens,
          used_tokens: quota.usedTokens,
          remaining_tokens: quota.remainingTokens,
          daily_tokens: quota.dailyTokens,
          daily_used_tokens: quota.dailyUsedTokens,
          remaining_daily_tokens: quota.remainingDailyTokens,
          signup_tokens: quota.signupTokens,
          signup_used_tokens: quota.signupUsedTokens,
          remaining_signup_tokens: quota.remainingSignupTokens,
          ...(keyBudget ? { key_budget_tokens: keyBudget } : {}),
        },
      },
      { status: 402 }
    );
  }

  const options = {
    temperature:
      typeof body.temperature === 'number' && Number.isFinite(body.temperature)
        ? body.temperature
        : undefined,
    topP:
      typeof body.top_p === 'number' && Number.isFinite(body.top_p) ? body.top_p : undefined,
    stop: body.stop,
    responseFormat: body.response_format,
    reasoningEffort: typeof body.reasoning_effort === 'string' ? body.reasoning_effort : undefined,
    parallelToolCalls:
      typeof body.parallel_tool_calls === 'boolean' ? body.parallel_tool_calls : undefined,
    maxTokens:
      typeof body.max_completion_tokens === 'number' &&
      Number.isFinite(body.max_completion_tokens) &&
      body.max_completion_tokens >= 1
        ? Math.floor(body.max_completion_tokens)
        : typeof body.max_tokens === 'number' &&
            Number.isFinite(body.max_tokens) &&
            body.max_tokens >= 1
          ? Math.floor(body.max_tokens)
          : undefined,
    images: images.length > 0 ? images : undefined,
    tools: Array.isArray(body.tools) ? (body.tools as never[]) : undefined,
    toolChoice: body.tool_choice,
    signal: req.signal,
    allowSubstitute: isAuto,
    prefersFree: !canUsePaid,
    wantsReasoning,
    needsTools,
  };

  void touchApiKey(client.id);

  const canCache = isCacheableRequest({
    temperature: options.temperature,
    cache: typeof body.cache === 'boolean' ? body.cache : undefined,
    hasImages: images.length > 0,
  });
  const cacheKey = canCache
    ? buildPromptFingerprint(model.slug, messages, {
        userId: client.userId,
        temperature: options.temperature,
        topP: options.topP,
        maxTokens: options.maxTokens,
        stop: options.stop,
        tools: options.tools,
        toolChoice: options.toolChoice,
        responseFormat: options.responseFormat,
        reasoningEffort: options.reasoningEffort,
        parallelToolCalls: options.parallelToolCalls,
        images: options.images,
      })
    : null;

  if (cacheKey) {
    const cached = getCachedPromptResponse(cacheKey);
    if (cached) {
      if (body.stream) {
        return streamCachedResponse({ client, model, cached, plan });
      }
      return await serveCachedResponse({ client, model, cached });
    }
  }

  if (body.stream) {
    return streamResponse({
      client,
      model,
      messages,
      options,
      plan,
      substituted,
      cacheKey,
    });
  }

  const startedAt = Date.now();

  try {
    const outcome = await routeGenerate(model, messages, options);
    const latencyMs = Date.now() - startedAt;
    const usage = outcome.response.usage || {};
    const servedSlug = outcome.modelSlug || model.slug;

    if (
      cacheKey &&
      !outcome.substitute &&
      (outcome.response.content || outcome.response.toolCalls?.length)
    ) {
      storeCachedPromptResponse(cacheKey, {
        response: outcome.response,
        provider: outcome.provider,
        model: outcome.model,
      });
    }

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
      endpoint: '/api/v1/chat/completions',
    });

    return NextResponse.json(
      {
        id: `aether-${crypto.randomUUID()}`,
        object: 'chat.completion',
        created: Math.floor(Date.now() / 1000),
        model: servedSlug,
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
          'x-aether-model': servedSlug,
          'x-aether-substitute': outcome.substitute ? '1' : '0',
          'x-aether-cache': 'MISS',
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
      statusCode: status,
      latencyMs,
      errorMessage: error.message,
      endpoint: '/api/v1/chat/completions',
    });

    return errorResponse(
      `Model "${model.slug}" returned an error (HTTP ${status}) and could not complete the request.`,
      status,
      'server_error',
      'model_execution_error'
    );
  }
}

/** Serves an immediate cached response without calling upstream models. */
async function serveCachedResponse({
  client,
  model,
  cached,
}: {
  client: { id: string; userId: string };
  model: ResolvedModel;
  cached: { response: AIResponse; provider: string; model: string };
}) {
  const usage = cached.response.usage || {};
  const promptTokens = usage.inputTokens ?? 0;
  const completionTokens = usage.outputTokens ?? 0;
  const totalTokens = usage.totalTokens ?? promptTokens + completionTokens;

  await recordRequest({
    userId: client.userId,
    apiKeyId: client.id,
    modelSlug: model.slug,
    provider: cached.provider,
    upstreamModel: cached.model,
    status: 'SUCCESS',
    statusCode: 200,
    latencyMs: 1,
    inputTokens: promptTokens,
    outputTokens: completionTokens,
    totalTokens,
    fallbackTriggered: false,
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
            content: cached.response.content,
            ...(cached.response.toolCalls?.length
              ? {
                  tool_calls: cached.response.toolCalls.map((tc) => ({
                    id: `call_${crypto.randomUUID().slice(0, 8)}`,
                    type: 'function',
                    function: { name: tc.name, arguments: tc.arguments },
                  })),
                }
              : {}),
          },
          finish_reason: cached.response.finishReason || 'stop',
        },
      ],
      usage: {
        prompt_tokens: promptTokens,
        completion_tokens: completionTokens,
        total_tokens: totalTokens,
      },
    },
    {
      headers: {
        'x-aether-model': model.slug,
        'x-aether-substitute': '0',
        'x-aether-cache': 'HIT',
      },
    }
  );
}

/** Streams a cached response immediately via SSE chunks. */
function streamCachedResponse({
  client,
  model,
  cached,
  plan,
}: {
  client: { id: string; userId: string };
  model: ResolvedModel;
  cached: { response: AIResponse; provider: string; model: string };
  plan: string;
}) {
  const encoder = new TextEncoder();
  const completionId = `aether-${crypto.randomUUID()}`;
  const usage = cached.response.usage || {};
  const promptTokens = usage.inputTokens ?? 0;
  const completionTokens = usage.outputTokens ?? 0;
  const totalTokens = usage.totalTokens ?? promptTokens + completionTokens;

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

      if (cached.response.content) {
        send(chunk({ content: cached.response.content }));
      }
      if (cached.response.toolCalls?.length) {
        send(
          chunk({
            tool_calls: cached.response.toolCalls.map((tc, index) => ({
              index,
              id: `call_${crypto.randomUUID().slice(0, 8)}`,
              type: 'function',
              function: { name: tc.name, arguments: tc.arguments },
            })),
          })
        );
      }
      send(
        chunk(
          {},
          cached.response.toolCalls?.length
            ? 'tool_calls'
            : cached.response.finishReason || 'stop'
        )
      );

      send({
        id: completionId,
        object: 'chat.completion.chunk',
        created: Math.floor(Date.now() / 1000),
        model: model.slug,
        choices: [],
        usage: {
          prompt_tokens: promptTokens,
          completion_tokens: completionTokens,
          total_tokens: totalTokens,
        },
        aether: {
          model: model.slug,
          substitute: false,
          cached: true,
        },
      });

      controller.enqueue(encoder.encode('data: [DONE]\n\n'));
      controller.close();

      await recordRequest({
        userId: client.userId,
        apiKeyId: client.id,
        modelSlug: model.slug,
        provider: cached.provider,
        upstreamModel: cached.model,
        status: 'SUCCESS',
        statusCode: 200,
        latencyMs: 1,
        inputTokens: promptTokens,
        outputTokens: completionTokens,
        totalTokens,
        fallbackTriggered: false,
        endpoint: '/api/v1/chat/completions',
      });
    },
  });

  return new NextResponse(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'x-aether-model': model.slug,
      'x-aether-substitute': '0',
      'x-aether-cache': 'HIT',
      'x-aether-plan': plan,
    },
  });
}

/** Streams an OpenAI-shaped SSE response. */
function streamResponse({
  client,
  model,
  messages,
  options,
  plan,
  substituted,
  cacheKey,
}: {
  client: { id: string; userId: string };
  model: ResolvedModel;
  messages: Message[];
  options: Record<string, unknown>;
  plan: string;
  substituted: boolean;
  cacheKey?: string | null;
}) {
  const encoder = new TextEncoder();
  const startedAt = Date.now();
  const completionId = `aether-${crypto.randomUUID()}`;
  // The rough input count, used when the provider sends no usage block.
  const estimate = estimateRequestTokens(messages as Array<{ content?: unknown }>);

  let providerName = model.providerName;
  let upstreamModel = model.upstreamModel;
  let servedModelSlug = model.slug;
  let usedSubstitute = substituted;
  let inputTokens = 0;
  let outputTokens = 0;
  let totalTokens = 0;
  let answer = '';
  let hadToolCalls = false;
  let failure: string | null = null;
  let upstreamFailure: string | null = null;
  let statusCode: number | undefined;
  let sentFinishReason = false;

  const stream = new ReadableStream({
    async start(controller) {
      const send = (payload: unknown) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
      };

      const chunk = (delta: Record<string, unknown>, finishReason: string | null = null) => ({
        id: completionId,
        object: 'chat.completion.chunk',
        created: Math.floor(Date.now() / 1000),
        model: servedModelSlug,
        choices: [{ index: 0, delta, finish_reason: finishReason }],
      });

      try {
        for await (const event of routeStream(model, messages, options as never)) {
          if (event.modelSlug) servedModelSlug = event.modelSlug;
          if (event.type === 'text') {
            if (event.substituted) usedSubstitute = true;
            if (event.reasoning) {
              send(chunk({ reasoning_content: event.reasoning }));
            }
            if (event.content) {
              answer += event.content;
              send(chunk({ content: event.content }));
            }
            continue;
          }

          if (event.type === 'tool_call' && event.toolCalls?.length) {
            hadToolCalls = true;
            if (event.substituted) usedSubstitute = true;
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
            if (event.modelSlug) servedModelSlug = event.modelSlug;
            if (event.substituted) usedSubstitute = true;
            if (event.finishReason) {
              sentFinishReason = true;
              send(chunk({}, event.finishReason));
            }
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

      const producedOutput = Boolean(answer) || hadToolCalls;
      const failedWithNoOutput = Boolean(failure) && !producedOutput && totalTokens === 0;

      // The provider's numbers are authoritative. A provider that sends no
      // usage block would otherwise record zero, which makes the caller's
      // usage read as nothing when they spent something. Failed requests that
      // produced no output are never charged.
      const reported = totalTokens > 0;
      const countedInput = failedWithNoOutput ? 0 : reported ? inputTokens : estimate;
      const countedOutput = failedWithNoOutput
        ? 0
        : reported
          ? outputTokens
          : Math.max(1, Math.ceil(answer.length / 4));
      const countedTotal = failedWithNoOutput
        ? 0
        : reported
          ? totalTokens
          : countedInput + countedOutput;

      if (failure) {
        send({
          error: {
            message: failure,
            type: 'server_error',
            code: 'upstream_error',
          },
        });
      } else {
        if (!sentFinishReason) {
          send(chunk({}, hadToolCalls ? 'tool_calls' : 'stop'));
        }

        // Cache successful non-substituted text responses for deterministic/cacheable queries
        if (answer && cacheKey && !usedSubstitute && !hadToolCalls) {
          storeCachedPromptResponse(cacheKey, {
            response: {
              content: answer,
              finishReason: 'stop',
              provider: providerName,
              model: upstreamModel,
              usage: {
                inputTokens: countedInput,
                outputTokens: countedOutput,
                totalTokens: countedTotal,
              },
            },
            provider: providerName,
            model: upstreamModel,
          });
        }

        // The usage block, mirroring the non-streaming response.
        // Exact counted tokens are always populated so IDEs (Cursor, Claude Code)
        // receive accurate token metrics even when the upstream omits stream usage.
        send({
          id: completionId,
          object: 'chat.completion.chunk',
          created: Math.floor(Date.now() / 1000),
          model: servedModelSlug,
          choices: [],
          usage: {
            prompt_tokens: countedInput,
            completion_tokens: countedOutput,
            total_tokens: countedTotal,
          },
          aether: {
            model: servedModelSlug,
            substitute: usedSubstitute,
          },
        });
      }

      controller.enqueue(encoder.encode('data: [DONE]\n\n'));
      controller.close();

      const latencyMs = Date.now() - startedAt;

      await recordRequest({
        userId: client.userId,
        apiKeyId: client.id,
        modelSlug: servedModelSlug,
        provider: providerName,
        upstreamModel,
        status: failure ? 'FAILURE' : 'SUCCESS',
        statusCode: failure ? statusCode ?? 502 : 200,
        latencyMs,
        inputTokens: countedInput,
        outputTokens: countedOutput,
        totalTokens: countedTotal,
        fallbackTriggered: usedSubstitute,
        errorMessage: upstreamFailure ?? failure ?? undefined,
        endpoint: '/api/v1/chat/completions',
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
      'x-aether-cache': 'MISS',
      'x-aether-plan': plan,
    },
  });
}
