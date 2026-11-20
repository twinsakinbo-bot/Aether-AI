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
 * Image generation.
 *
 * The body and the answer are OpenAI's, because that is what a client
 * already knows how to send and read. The images come back base64 encoded
 * (or as URLs when an upstream returns hosted image URLs).
 */

interface ImageBody {
  model?: unknown;
  prompt?: unknown;
  n?: unknown;
  size?: unknown;
}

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

  let body: ImageBody;
  try {
    const raw: unknown = await req.json();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return NextResponse.json(
        { error: { message: 'The request body must be a JSON object.', type: 'invalid_request_error' } },
        { status: 400 }
      );
    }
    body = raw as ImageBody;
  } catch {
    return NextResponse.json(
      { error: { message: 'The request body is not valid JSON.', type: 'invalid_request_error' } },
      { status: 400 }
    );
  }

  if (typeof body.prompt !== 'string' || !body.prompt.trim()) {
    return NextResponse.json(
      { error: { message: 'A prompt is required.', type: 'invalid_request_error' } },
      { status: 400 }
    );
  }
  if (body.model !== undefined && typeof body.model !== 'string') {
    return NextResponse.json(
      { error: { message: '`model` must be a string when provided.', type: 'invalid_request_error' } },
      { status: 400 }
    );
  }
  if (body.size !== undefined && typeof body.size !== 'string') {
    return NextResponse.json(
      { error: { message: '`size` must be a string when provided.', type: 'invalid_request_error' } },
      { status: 400 }
    );
  }

  let count = 1;
  if (body.n !== undefined) {
    if (typeof body.n !== 'number' || !Number.isInteger(body.n) || body.n < 1 || body.n > 4) {
      return NextResponse.json(
        { error: { message: '`n` must be an integer between 1 and 4.', type: 'invalid_request_error' } },
        { status: 400 }
      );
    }
    count = body.n;
  }

  const canUsePaid = planCanUsePaidModels(plan) || (await userHasWalletBalance(client.userId));
  const requested = (typeof body.model === 'string' && body.model.trim() ? body.model : 'auto').trim();
  const autoRequested = isAutoModelSlug(requested);

  const model = autoRequested
    ? await resolveMediaModel(requested, 'image', { prefersFree: !canUsePaid })
    : await resolveModel(requested);

  if (!model && autoRequested) {
    if (!canUsePaid) {
      const metered = await resolveMediaModel(requested, 'image', { prefersFree: false });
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
      { error: { message: 'No image model is available right now.', type: 'server_error' } },
      { status: 503 }
    );
  }

  if (!model) {
    return NextResponse.json(
      { error: { message: `Unknown model "${requested}".`, type: 'invalid_request_error' } },
      { status: 404 }
    );
  }

  if (!model.capabilities.includes('image')) {
    return NextResponse.json(
      {
        error: {
          message: `"${model.slug}" is not an image model.`,
          type: 'invalid_request_error',
          code: 'not_an_image_model',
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

  const prompt = body.prompt.trim();
  const estimate = estimateRequestTokens([{ content: prompt }]) * count;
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

  try {
    const result = await routeMedia(model, 'image', {
      prompt,
      size: typeof body.size === 'string' ? body.size : undefined,
      count,
    });

    const images = result.images || [];
    if (images.length === 0) {
      return NextResponse.json(
        { error: { message: 'The backend returned no image.', type: 'server_error' } },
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
      endpoint: '/api/v1/images/generations',
    });

    const data = images.map((img) => {
      if (img.startsWith('http://') || img.startsWith('https://')) {
        return { url: img };
      }
      const stripped = img.replace(/^data:[^;]+;base64,/i, '');
      return { b64_json: stripped };
    });

    return NextResponse.json(
      {
        created: Math.floor(Date.now() / 1000),
        data,
      },
      {
        headers: {
          'x-aether-model': model.slug,
        },
      }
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
      endpoint: '/api/v1/images/generations',
    });

    return NextResponse.json(
      { error: { message: 'The image could not be generated.', type: 'server_error' } },
      { status: 502 }
    );
  }
}
