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
 * Video generation.
 *
 * Video is the one kind that is usually asynchronous: the backend starts a
 * job and answers with an id rather than with the file. Both answers are
 * returned as they came. A caller who gets an id polls the same id with the
 * backend's own route, which the gateway does not proxy, because the job has
 * already left the request that started it.
 */

interface VideoBody {
  model?: string;
  prompt?: string;
}

export async function POST(req: NextRequest) {
  const client = await authenticateGatewayClient(req);
  if (!client) {
    return NextResponse.json(
      { error: { message: 'A valid API key is required.', type: 'invalid_request_error' } },
      { status: 401 }
    );
  }

  let body: VideoBody;
  try {
    body = (await req.json()) as VideoBody;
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
    ? await resolveMediaModel(requested, 'video', { prefersFree: !canUsePaid })
    : await resolveModel(requested);

  if (!model && autoRequested) {
    if (!canUsePaid) {
      const metered = await resolveMediaModel(requested, 'video', { prefersFree: false });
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
      { error: { message: 'No video model is available right now.', type: 'server_error' } },
      { status: 503 }
    );
  }

  if (!model) {
    return NextResponse.json(
      { error: { message: `Unknown model "${requested}".`, type: 'invalid_request_error' } },
      { status: 404 }
    );
  }

  if (!model.capabilities.includes('video')) {
    return NextResponse.json(
      {
        error: {
          message: `"${model.slug}" is not a video model.`,
          type: 'invalid_request_error',
          code: 'not_a_video_model',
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

  const estimate = estimateRequestTokens([{ content: body.prompt }]);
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
    const result = await routeMedia(model, 'video', { prompt: body.prompt });

    if (result.video) {
      // The backend answered with the finished file rather than a job id.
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
        endpoint: '/api/v1/videos/generations',
      });

      return NextResponse.json(
        {
          id: result.id || `vid_${Date.now()}`,
          object: 'video.generation',
          created: Math.floor(Date.now() / 1000),
          model: model.slug,
          status: 'succeeded',
          video: result.video,
        },
        { headers: { 'x-aether-model': model.slug } }
      );
    }

    if (!result.id) {
      return NextResponse.json(
        { error: { message: 'The backend returned no video job.', type: 'server_error' } },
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
      endpoint: '/api/v1/videos/generations',
    });

    return NextResponse.json(
      {
        id: result.id,
        object: 'video.generation',
        created: Math.floor(Date.now() / 1000),
        model: model.slug,
        status: result.status ?? 'queued',
      },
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
      endpoint: '/api/v1/videos/generations',
    });

    return NextResponse.json(
      { error: { message: 'The video job could not be started.', type: 'server_error' } },
      { status: 502 }
    );
  }
}
