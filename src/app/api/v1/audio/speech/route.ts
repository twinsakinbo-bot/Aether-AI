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
 * Text to speech.
 *
 * The body is OpenAI's, because that is what a client already knows how to
 * send. The answer is the audio itself, with the content type the caller
 * asked for.
 */

interface SpeechBody {
  model?: string;
  input?: string;
  voice?: string;
  response_format?: string;
  speed?: number;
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
      { error: { message: 'A valid API key is required.', type: 'invalid_request_error' } },
      { status: 401 }
    );
  }

  let body: SpeechBody;
  try {
    body = (await req.json()) as SpeechBody;
  } catch {
    return NextResponse.json(
      { error: { message: 'The request body is not valid JSON.', type: 'invalid_request_error' } },
      { status: 400 }
    );
  }

  if (!body.input?.trim()) {
    return NextResponse.json(
      { error: { message: 'Some input text is required.', type: 'invalid_request_error' } },
      { status: 400 }
    );
  }

  const plan = resolvePlanId(client.planOverride || client.user.plan || 'free');
  const canUsePaid = planCanUsePaidModels(plan) || (await userHasWalletBalance(client.userId));
  const requested = (body.model || 'auto').trim();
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
  const estimate = estimateRequestTokens([{ content: body.input }]);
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
  const format = (body.response_format || 'mp3').toLowerCase();

  try {
    const result = await routeMedia(model, 'speech', {
      text: body.input,
      voice: body.voice,
      format,
      speed: body.speed,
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
