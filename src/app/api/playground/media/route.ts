import { NextRequest, NextResponse } from 'next/server';
import { resolveSession } from '@/lib/auth/session';
import { isAutoModelSlug, resolveMediaModel, resolveModel, routeMedia } from '@/lib/gateway/router';
import {
  checkQuota,
  estimateRequestTokens,
  planCanUsePaidModels,
  rateLimitsFor,
  recordRequest,
  userHasWalletBalance,
} from '@/lib/gateway/usage';
import { resolvePlanId } from '@/lib/billing/plans';
import { checkRateLimit } from '@/lib/security/rate-limiter';
import type { MediaKind } from '@/lib/gateway/media';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_AUDIO_BASE64_LENGTH = 35 * 1024 * 1024; // ~25 MiB decoded audio

/**
 * The playground's media endpoint.
 *
 * The public media routes authenticate with an API key. The playground has no
 * key, because the point of it is to try a model before creating one, so this
 * route runs the same routing and metering against the account session
 * instead.
 *
 * It answers with JSON in every case, because the browser needs to show the
 * result rather than save it as a file.
 */

interface MediaPlaygroundBody {
  /** 'image' | 'speech' | 'transcription' | 'video' */
  kind?: unknown;
  model?: unknown;
  prompt?: unknown;
  voice?: unknown;
  format?: unknown;
  size?: unknown;
  speed?: unknown;
  /** Base64 audio and its media type, for a transcription. */
  audio?: { data?: unknown; mediaType?: unknown };
}

const KINDS: MediaKind[] = ['image', 'speech', 'transcription', 'video'];

/** The capability a model must carry to answer a request of this kind. */
const REQUIRED_CAPABILITY: Record<MediaKind, string> = {
  image: 'image',
  speech: 'speech',
  transcription: 'transcription',
  video: 'video',
};

export async function POST(req: NextRequest) {
  const session = await resolveSession(req);
  if (session.isGuest || !session.userId) {
    return NextResponse.json({ error: 'Sign in to use the playground.' }, { status: 401 });
  }

  let body: MediaPlaygroundBody;
  try {
    const raw: unknown = await req.json();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return NextResponse.json({ error: 'The request body must be a JSON object.' }, { status: 400 });
    }
    body = raw as MediaPlaygroundBody;
  } catch {
    return NextResponse.json({ error: 'The request body is not valid JSON.' }, { status: 400 });
  }

  const kind = typeof body.kind === 'string' ? (body.kind as MediaKind) : undefined;
  if (!kind || !KINDS.includes(kind)) {
    return NextResponse.json(
      { error: '`kind` must be one of image, speech, transcription, video.' },
      { status: 400 }
    );
  }

  if (body.model !== undefined && typeof body.model !== 'string') {
    return NextResponse.json({ error: '`model` must be a string when provided.' }, { status: 400 });
  }

  const requested = (typeof body.model === 'string' && body.model.trim() ? body.model : 'auto').trim();
  const autoRequested = isAutoModelSlug(requested);

  let audioPayload: { data: string; mediaType: string } | undefined;
  let promptText = '';

  if (kind === 'transcription') {
    if (
      !body.audio ||
      typeof body.audio !== 'object' ||
      typeof body.audio.data !== 'string' ||
      !body.audio.data.trim()
    ) {
      return NextResponse.json({ error: 'An audio file is required.' }, { status: 400 });
    }
    if (body.audio.data.length > MAX_AUDIO_BASE64_LENGTH) {
      return NextResponse.json({ error: 'Audio file exceeds the 25 MB limit.' }, { status: 413 });
    }
    audioPayload = {
      data: body.audio.data,
      mediaType:
        typeof body.audio.mediaType === 'string' && body.audio.mediaType.trim()
          ? body.audio.mediaType.trim()
          : 'audio/wav',
    };
  } else {
    if (typeof body.prompt !== 'string' || !body.prompt.trim()) {
      return NextResponse.json({ error: 'A prompt is required.' }, { status: 400 });
    }
    promptText = body.prompt.trim();
  }

  const speed =
    typeof body.speed === 'number' && Number.isFinite(body.speed) && body.speed >= 0.25 && body.speed <= 4
      ? body.speed
      : undefined;

  const plan = resolvePlanId(session.plan || 'free');
  const limits = await rateLimitsFor(plan);
  const rateLimit = checkRateLimit(`playground:${session.userId}`, limits.requestsPerMinute, 60_000);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        error: `Rate limit exceeded (${limits.requestsPerMinute} requests/min). Retry in ${rateLimit.resetSeconds}s.`,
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

  const canUsePaid = planCanUsePaidModels(plan) || (await userHasWalletBalance(session.userId));
  const model = autoRequested
    ? await resolveMediaModel(requested, kind, { prefersFree: !canUsePaid })
    : await resolveModel(requested);

  if (!model && autoRequested) {
    if (!canUsePaid) {
      const metered = await resolveMediaModel(requested, kind, { prefersFree: false });
      if (metered) {
        return NextResponse.json(
          {
            error: `"${metered.slug}" is a metered model. Upgrade the plan to try it.`,
            code: 'model_upgrade_required',
            requiredPlan: 'pro',
          },
          { status: 402 }
        );
      }
    }
    return NextResponse.json(
      { error: `No ${kind} model is available right now.` },
      { status: 503 }
    );
  }

  if (!model) {
    return NextResponse.json(
      { error: 'That model is not available. Pick another one from the list.' },
      { status: 404 }
    );
  }

  if (!model.capabilities.includes(REQUIRED_CAPABILITY[kind])) {
    return NextResponse.json(
      { error: `"${model.slug}" cannot answer a ${kind} request.` },
      { status: 400 }
    );
  }

  if (!model.isFree && !canUsePaid) {
    return NextResponse.json(
      {
        error: `"${model.slug}" is a metered model. Upgrade the plan to try it.`,
        code: 'model_upgrade_required',
        requiredPlan: 'pro',
      },
      { status: 402 }
    );
  }

  const estimate =
    kind === 'transcription' && audioPayload
      ? Math.max(1, Math.ceil((audioPayload.data.length * 0.75) / 1000))
      : estimateRequestTokens([{ content: promptText }]);
  const { allowed, quota, limit } = await checkQuota(session.userId, plan, estimate);
  if (!allowed) {
    const message =
      limit === 'daily'
        ? "You have used today's token allowance for this plan. It resets at midnight UTC."
        : limit === 'signup'
          ? 'You have used the tokens your account was given when you signed up. Choose a plan to keep going.'
          : 'Your monthly token allowance is used up. Upgrade the plan to keep going.';

    return NextResponse.json(
      { error: message, code: 'insufficient_quota', limit: limit ?? 'monthly', quota },
      { status: 402 }
    );
  }

  const startedAt = Date.now();
  const format = typeof body.format === 'string' && body.format.trim() ? body.format.trim() : undefined;

  try {
    const result = await routeMedia(model, kind, {
      prompt: promptText || undefined,
      text: promptText || undefined,
      voice: typeof body.voice === 'string' ? body.voice : undefined,
      format,
      size: typeof body.size === 'string' ? body.size : undefined,
      speed,
      count: 1,
      audio: audioPayload,
    });

    const payload: Record<string, unknown> = { model: model.slug, kind };

    if (kind === 'image') {
      if (!result.images?.length) throw new Error('The backend returned no image.');
      payload.images = result.images;
    } else if (kind === 'speech') {
      if (!result.audio?.length) throw new Error('The backend returned no audio.');
      payload.audio = result.audio.toString('base64');
      payload.format = format || 'mp3';
    } else if (kind === 'transcription') {
      payload.text = result.text ?? '';
    } else {
      if (result.video) {
        payload.video = result.video;
        payload.status = 'succeeded';
      } else {
        if (!result.id) throw new Error('The backend returned no video job.');
        payload.id = result.id;
        payload.status = result.status ?? 'queued';
      }
    }

    await recordRequest({
      userId: session.userId,
      apiKeyId: null,
      modelSlug: model.slug,
      provider: result.provider,
      upstreamModel: model.upstreamModel,
      status: 'SUCCESS',
      statusCode: 200,
      latencyMs: Date.now() - startedAt,
      inputTokens: estimate,
      totalTokens: estimate,
      endpoint: '/api/playground/media',
    });

    return NextResponse.json({ data: payload });
  } catch (err: unknown) {
    await recordRequest({
      userId: session.userId,
      apiKeyId: null,
      modelSlug: model.slug,
      provider: model.providerName,
      upstreamModel: model.upstreamModel,
      status: 'FAILURE',
      statusCode: 502,
      latencyMs: Date.now() - startedAt,
      errorMessage: (err as Error).message,
      endpoint: '/api/playground/media',
    });

    return NextResponse.json(
      { error: 'The model could not complete that request.' },
      { status: 502 }
    );
  }
}
