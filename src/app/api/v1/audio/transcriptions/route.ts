import { NextRequest, NextResponse } from 'next/server';
import { authenticateGatewayClient } from '@/lib/gateway/auth';
import { isAutoModelSlug, resolveMediaModel, resolveModel, routeMedia } from '@/lib/gateway/router';
import {
  checkQuota,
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

const MAX_AUDIO_BYTES = 25 * 1024 * 1024; // 25 MiB cap

/**
 * Speech to text.
 *
 * The request is a form with the audio in it, the way OpenAI's endpoint takes
 * it. The answer is the transcript.
 */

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

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json(
      { error: { message: 'The request must be a form with a file in it.', type: 'invalid_request_error' } },
      { status: 400 }
    );
  }

  const requested = String(form.get('model') || 'auto').trim();
  const file = form.get('file');

  if (!file || typeof file === 'string') {
    return NextResponse.json(
      { error: { message: 'An audio file is required.', type: 'invalid_request_error' } },
      { status: 400 }
    );
  }

  const audioFile = file as File;
  if (audioFile.size <= 0) {
    return NextResponse.json(
      { error: { message: 'The uploaded audio file is empty.', type: 'invalid_request_error' } },
      { status: 400 }
    );
  }
  if (audioFile.size > MAX_AUDIO_BYTES) {
    return NextResponse.json(
      { error: { message: 'Audio file exceeds the 25 MB limit.', type: 'invalid_request_error' } },
      { status: 413 }
    );
  }

  const canUsePaid = planCanUsePaidModels(plan) || (await userHasWalletBalance(client.userId));
  const autoRequested = isAutoModelSlug(requested);

  const model = autoRequested
    ? await resolveMediaModel(requested, 'transcription', { prefersFree: !canUsePaid })
    : await resolveModel(requested);

  if (!model && autoRequested) {
    if (!canUsePaid) {
      const metered = await resolveMediaModel(requested, 'transcription', { prefersFree: false });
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
      { error: { message: 'No transcription model is available right now.', type: 'server_error' } },
      { status: 503 }
    );
  }

  if (!model) {
    return NextResponse.json(
      { error: { message: `Unknown model "${requested}".`, type: 'invalid_request_error' } },
      { status: 404 }
    );
  }

  if (!model.capabilities.includes('transcription')) {
    return NextResponse.json(
      {
        error: {
          message: `"${model.slug}" is not a transcription model.`,
          type: 'invalid_request_error',
          code: 'not_a_transcription_model',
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

  // Transcription is priced by the length of the audio, and the gateway
  // counts characters rather than milliseconds, so the estimate is rough. The
  // provider's own count is what gets recorded when it sends one.
  const estimate = Math.max(1, Math.ceil(audioFile.size / 1000));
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
  const mediaType = audioFile.type || 'audio/wav';
  const data = Buffer.from(await audioFile.arrayBuffer()).toString('base64');
  const startedAt = Date.now();

  try {
    const result = await routeMedia(model, 'transcription', {
      audio: { data, mediaType },
    });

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
      endpoint: '/api/v1/audio/transcriptions',
    });

    return NextResponse.json(
      { text: result.text ?? '' },
      { headers: { 'x-aether-model': model.slug } }
    );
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
      endpoint: '/api/v1/audio/transcriptions',
    });

    return NextResponse.json(
      { error: { message: 'The audio could not be transcribed.', type: 'server_error' } },
      { status: 502 }
    );
  }
}
