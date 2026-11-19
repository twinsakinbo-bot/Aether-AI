import { NextRequest, NextResponse } from 'next/server';
import { authenticateGatewayClient } from '@/lib/gateway/auth';
import { isAutoModelSlug, resolveMediaModel, resolveModel, routeMedia } from '@/lib/gateway/router';
import {
  checkQuota,
  estimateRequestTokens,
  planCanUsePaidModels,
  recordRequest,
  userHasWalletBalance,
} from '@/lib/gateway/usage';
import { resolvePlanId } from '@/lib/billing/plans';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Image generation.
 *
 * The body and the answer are OpenAI's, because that is what a client
 * already knows how to send and read. The images come back base64 encoded,
 * which is what the OpenAI endpoint does when it is asked for them that way.
 */

interface ImageBody {
  model?: string;
  prompt?: string;
  n?: number;
  size?: string;
}

export async function POST(req: NextRequest) {
  const client = await authenticateGatewayClient(req);
  if (!client) {
    return NextResponse.json(
      { error: { message: 'A valid API key is required.', type: 'invalid_request_error' } },
      { status: 401 }
    );
  }

  let body: ImageBody;
  try {
    body = (await req.json()) as ImageBody;
  } catch {
    return NextResponse.json(
      { error: { message: 'The request body is not valid JSON.', type: 'invalid_request_error' } },
      { status: 400 }
    );
  }

  if (!body.prompt?.trim()) {
    return NextResponse.json(
      { error: { message: 'A prompt is required.', type: 'invalid_request_error' } },
      { status: 400 }
    );
  }

  const plan = resolvePlanId(client.planOverride || client.user.plan || 'free');
  const canUsePaid = planCanUsePaidModels(plan) || (await userHasWalletBalance(client.userId));
  const requested = (body.model || 'auto').trim();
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

  const count = Math.min(Math.max(body.n || 1, 1), 4);
  const estimate = estimateRequestTokens([{ content: body.prompt }]) * count;
  const { allowed, quota, limit } = await checkQuota(client.userId, plan, estimate);
  if (!allowed) {
    return NextResponse.json(
      {
        error: {
          message:
            limit === 'daily'
              ? "You have used today's token allowance for this plan."
              : 'Your token allowance is used up.',
          type: 'insufficient_quota',
          code: 'insufficient_quota',
        },
        usage: { plan: quota.planSlug, remaining_tokens: quota.remainingTokens },
      },
      { status: 402 }
    );
  }

  const startedAt = Date.now();

  try {
    const result = await routeMedia(model, 'image', {
      prompt: body.prompt,
      size: body.size,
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

    return NextResponse.json(
      {
        created: Math.floor(Date.now() / 1000),
        data: images.map((b64) => ({ b64_json: b64 })),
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
