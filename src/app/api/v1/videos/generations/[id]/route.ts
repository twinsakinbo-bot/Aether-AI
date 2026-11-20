import { NextRequest, NextResponse } from 'next/server';
import { authenticateGatewayClient } from '@/lib/gateway/auth';
import { resolveModel, pollVideoStatus } from '@/lib/gateway/router';
import { planCanUsePaidModels, userHasWalletBalance } from '@/lib/gateway/usage';
import { parsePlanOverride, touchApiKey } from '@/lib/gateway/keys';
import { resolvePlanId } from '@/lib/billing/plans';
import { checkRateLimit } from '@/lib/security/rate-limiter';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Video job status.
 *
 * Starting a video job answers with an id, and this is how a caller finds out
 * what happened to it. The same job can be polled as often as the caller
 * likes, because the answer is read from the backend that started the job
 * and the gateway meters nothing for a status read.
 *
 * The model that started the job is named in the query string, so the poll
 * asks the backends that could have started it. A poll without a model is
 * refused rather than guessed at, because the model is what tells the
 * gateway where the job lives.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const client = await authenticateGatewayClient(req);
  if (!client) {
    return NextResponse.json(
      { error: { message: 'A valid API key is required.', type: 'authentication_error' } },
      { status: 401 }
    );
  }

  const rateLimit = checkRateLimit(`video-status:${client.userId}`, 60, 60_000);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: { message: 'Too many status checks. Wait a moment.', type: 'rate_limit_error' } },
      {
        status: 429,
        headers: { 'Retry-After': String(rateLimit.resetSeconds) },
      }
    );
  }

  const { id } = await params;
  const jobId = (id || '').trim();
  if (!jobId) {
    return NextResponse.json(
      { error: { message: 'A job id is required.', type: 'invalid_request_error' } },
      { status: 400 }
    );
  }

  const modelSlug = (req.nextUrl.searchParams.get('model') || '').trim();
  if (!modelSlug) {
    return NextResponse.json(
      {
        error: {
          message: 'Name the model that started the job: /api/v1/videos/generations/<id>?model=<slug>.',
          type: 'invalid_request_error',
        },
      },
      { status: 400 }
    );
  }

  const model = await resolveModel(modelSlug);
  if (!model) {
    return NextResponse.json(
      { error: { message: `Unknown model "${modelSlug}".`, type: 'invalid_request_error' } },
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

  const { planSlug: overridePlan } = parsePlanOverride(client.planOverride);
  const plan = resolvePlanId(overridePlan || client.user.plan || 'free');
  const canUsePaid = planCanUsePaidModels(plan) || (await userHasWalletBalance(client.userId));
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

  void touchApiKey(client.id);

  try {
    const result = await pollVideoStatus(model, jobId);

    return NextResponse.json({
      id: jobId,
      object: 'video.generation',
      created: Math.floor(Date.now() / 1000),
      model: model.slug,
      status: result.status ?? 'processing',
      ...(result.video ? { video: result.video } : {}),
    });
  } catch (err: unknown) {
    console.warn(`[Gateway] video status poll failed for ${model.slug}:`, (err as Error)?.message);
    return NextResponse.json(
      {
        error: {
          message: 'Could not read video job status right now. Retry shortly.',
          type: 'server_error',
        },
      },
      { status: 502 }
    );
  }
}
