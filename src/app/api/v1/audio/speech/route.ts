import { NextRequest, NextResponse } from 'next/server';
import { authenticateGatewayClient } from '@/lib/gateway/auth';
import { isAutoModelSlug, resolveMediaModel, resolveModel, routeMedia } from '@/lib/gateway/router';
import {
  checkQuota,
  estimateRequestTokens,
  planCanUsePaidModels,
  rateLimitsFor,
  recordRequest,
  userHasWalletBalance,
} from '@/lib/gateway/usage';
import { parsePlanOverride, touchApiKey } from '@/lib/gateway/keys';
import { resolvePlanId } from '@/lib/billing/plans';
import { checkRateLimit } from '@/lib/security/rate-limiter';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Text to speech.
 *
 * The body is OpenAI's, because that is what a client already knows how to
 * send. The answer is the audio itself, with the content type the caller
 * asked for.
 */

interface SpeechBody {
  model?: unknown;
  input?: unknown;
  voice?: unknown;
  response_format?: unknown;
  speed?: unknown;
}

const CONTENT_TYPES: Record<string, string> = {
  mp3: 'audio/mpeg',
  opus: 'audio/opus',
  aac: 'audio/aac',
  flac: 'audio/flac',
  wav: 'audio/wav',
  pcm: 'audio/pcm',
};

export async function POST(req: NextRequest) {
  const client = await authenticateGatewayClient(req);
  if (!client) {
    return NextResponse.json(
      { error: { message: 'A valid API key is required.', type: 'authentication_error' } },
      { status: 401 }
    );
  }

  const { planSlug: overridePlan, budgetTokens: keyBudget } = parsePlanOverride(client.planOverride);
  const plan = resolvePlanId(overridePlan || client.user.plan || 'free');

  const limits = await rateLimitsFor(plan);
  const rateLimit = checkRateLimit(`gateway:${client.userId}`, limits.requestsPerMinute, 60_000);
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

  let body: SpeechBody;
  try {
    const raw: unknown = await req.json();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return NextResponse.json(
        { error: { message: 'The request body must be a JSON object.', type: 'invalid_request_error' } },
        { status: 400 }
      );
    }
    body = raw as SpeechBody;
  } catch {
    return NextResponse.json(
      { error: { message: 'The request body is not valid JSON.', type: 'invalid_request_error' } },
      { status: 400 }
    );
  }

  if (typeof body.input !== 'string' || !body.input.trim()) {
    return NextResponse.json(
      { error: { message: 'Some input text is required.', type: 'invalid_request_error' } },
      { status: 400 }
    );
  }
  if (body.model !== undefined && typeof body.model !== 'string') {
    return NextResponse.json(
      { error: { message: '`model` must be a string when provided.', type: 'invalid_request_error' } },
      { status: 400 }
    );
  }
  if (body.voice !== undefined && typeof body.voice !== 'string') {
    return NextResponse.json(
      { error: { message: '`voice` must be a string when provided.', type: 'invalid_request_error' } },
      { status: 400 }
    );
  }
  if (body.response_format !== undefined && typeof body.response_format !== 'string') {
    return NextResponse.json(
      { error: { message: '`response_format` must be a string when provided.', type: 'invalid_request_error' } },
      { status: 400 }
    );
  }
  if (
    body.speed !== undefined &&
    (typeof body.speed !== 'number' || !Number.isFinite(body.speed) || body.speed < 0.25 || body.speed > 4)
  ) {
    return NextResponse.json(
      { error: { message: '`speed` must be a number between 0.25 and 4.0.', type: 'invalid_request_error' } },
      { status: 400 }
    );
  }

  const canUsePaid = planCanUsePaidModels(plan) || (await userHasWalletBalance(client.userId));
  const requested = (typeof body.model === 'string' && body.model.trim() ? body.model : 'auto').trim();
  const autoRequested = isAutoModelSlug(requested);

  const model = autoRequested
    ? await resolveMediaModel(requested, 'speech', { prefersFree: !canUsePaid })
    : await resolveModel(requested);

  if (!model && autoRequested) {
    if (!canUsePaid) {
      const metered = await resolveMediaModel(requested, 'speech', { prefersFree: false });
      if (metered) {
        return NextResponse.json(
          {
            error: {
              message: `"${metered.slug}" is a metered model. Upgrade the plan to call it.`,
              type: 'insufficient_quota',
              code: 'model_upgrade_required',
            },
            required_plan: 'pro',
          },
          { status: 402 }
        );
      }
    }
    return NextResponse.json(
      { error: { message: 'No speech model is available right now.', type: 'server_error' } },
      { status: 503 }
    );
  }

  if (!model) {
    return NextResponse.json(
      { error: { message: `Unknown model "${requested}".`, type: 'invalid_request_error' } },
      { status: 404 }
    );
  }

  if (!model.capabilities.includes('speech')) {
    return NextResponse.json(
      {
        error: {
          message: `"${model.slug}" is not a speech model.`,
          type: 'invalid_request_error',
          code: 'not_a_speech_model',
        },
      },
      { status: 400 }
    );
  }

  if (!model.isFree && !canUsePaid) {
    return NextResponse.json(
      {
        error: {
          message: `"${model.slug}" is a metered model. Upgrade the plan to call it.`,
          type: 'insufficient_quota',
          code: 'model_upgrade_required',
        },
        required_plan: 'pro',
      },
      { status: 402 }
    );
  }

  // Speech is priced by the characters in the text, and the token estimate is
  // the closest thing the gateway has to that.
  const inputText = body.input;
  const estimate = estimateRequestTokens([{ content: inputText }]);
  const { allowed, quota, limit } = await checkQuota(client.userId, plan, estimate, {
    apiKeyId: client.id,
    keyBudgetTokens: keyBudget,
  });
  if (!allowed) {
    return NextResponse.json(
      {
        error: {
          message:
            limit === 'key_budget'
              ? `This API key has exceeded its monthly token budget (${keyBudget ? keyBudget.toLocaleString() : 'set'} tokens).`
              : limit === 'daily'
                ? "You have used today's token allowance for this plan."
                : 'Your token allowance is used up.',
          type: 'insufficient_quota',
          code: limit === 'key_budget' ? 'key_budget_exceeded' : 'insufficient_quota',
        },
        usage: { plan: quota.planSlug, remaining_tokens: quota.remainingTokens },
      },
      { status: 402 }
    );
  }

  void touchApiKey(client.id);
  const startedAt = Date.now();
  const requestedFormat =
    typeof body.response_format === 'string' && body.response_format.trim()
      ? body.response_format.trim().toLowerCase()
      : 'mp3';
  const format = CONTENT_TYPES[requestedFormat] ? requestedFormat : 'mp3';

  try {
    const result = await routeMedia(model, 'speech', {
      text: inputText,
      voice: typeof body.voice === 'string' ? body.voice : undefined,
      format,
      speed: typeof body.speed === 'number' ? body.speed : undefined,
    });

    if (!result.audio || result.audio.length === 0) {
      return NextResponse.json(
        { error: { message: 'The backend returned no audio.', type: 'server_error' } },
        { status: 502 }
      );
    }

    await recordRequest({
      userId: client.userId,
      apiKeyId: client.id,
      modelSlug: model.slug,
      provider: result.provider,
      upstreamModel: model.upstreamModel,
      status: 'SUCCESS',
      statusCode: 200,
      latencyMs: Date.now() - startedAt,
      inputTokens: estimate,
      totalTokens: estimate,
      endpoint: '/api/v1/audio/speech',
    });

    return new NextResponse(new Uint8Array(result.audio), {
      status: 200,
      headers: {
        'Content-Type': CONTENT_TYPES[format] || 'audio/mpeg',
        'Content-Length': String(result.audio.length),
        'Cache-Control': 'no-store',
        'x-aether-model': model.slug,
      },
    });
  } catch (err: unknown) {
    await recordRequest({
      userId: client.userId,
      apiKeyId: client.id,
      modelSlug: model.slug,
      provider: model.providerName,
      upstreamModel: model.upstreamModel,
      status: 'FAILURE',
      statusCode: 502,
      latencyMs: Date.now() - startedAt,
      errorMessage: (err as Error).message,
      endpoint: '/api/v1/audio/speech',
    });

    return NextResponse.json(
      { error: { message: 'The speech could not be generated.', type: 'server_error' } },
      { status: 502 }
    );
  }
}
