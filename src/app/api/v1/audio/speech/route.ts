import { NextRequest, NextResponse } from 'next/server';
import { authenticateGatewayClient } from '@/lib/gateway/auth';
import { resolveModel, routeMedia } from '@/lib/gateway/router';
import {
  checkQuota,
  estimateRequestTokens,
  planCanUsePaidModels,
  recordRequest,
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

  if (!body.model || !body.input?.trim()) {
    return NextResponse.json(
      { error: { message: 'A model and some input are required.', type: 'invalid_request_error' } },
      { status: 400 }
    );
  }

  const plan = resolvePlanId(client.planOverride || client.user.plan || 'free');
  const model = await resolveModel(body.model.trim());
  if (!model) {
    return NextResponse.json(
      { error: { message: `Unknown model "${body.model}".`, type: 'invalid_request_error' } },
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

  if (!model.isFree && !planCanUsePaidModels(plan)) {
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
