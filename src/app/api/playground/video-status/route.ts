import { NextRequest, NextResponse } from 'next/server';
import { resolveSession } from '@/lib/auth/session';
import { resolveModel, pollVideoStatus } from '@/lib/gateway/router';
import { planCanUsePaidModels, userHasWalletBalance } from '@/lib/gateway/usage';
import { resolvePlanId } from '@/lib/billing/plans';
import { checkRateLimit } from '@/lib/security/rate-limiter';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Video job status for the playground.
 *
 * The playground has no API key, so this route authenticates the account
 * session and reads the job from the backend that started it. It answers in
 * the same shape the playground's media route does, so one renderer covers
 * both the start and the poll.
 */
export async function GET(req: NextRequest) {
  const session = await resolveSession(req);
  if (session.isGuest || !session.userId) {
    return NextResponse.json({ error: 'Sign in to check a video job.' }, { status: 401 });
  }

  const jobId = (req.nextUrl.searchParams.get('id') || '').trim();
  const modelSlug = (req.nextUrl.searchParams.get('model') || '').trim();
  if (!jobId || !modelSlug) {
    return NextResponse.json({ error: 'A job id and a model are required.' }, { status: 400 });
  }

  const rateLimit = checkRateLimit(`video-status:${session.userId}`, 60, 60_000);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: 'Too many status checks. Wait a moment.' },
      { status: 429 }
    );
  }

  const model = await resolveModel(modelSlug);
  if (!model) {
    return NextResponse.json(
      { error: 'That model is not available. Pick another one from the list.' },
      { status: 404 }
    );
  }

  if (!model.capabilities.includes('video')) {
    return NextResponse.json(
      { error: `"${model.slug}" is not a video model.` },
      { status: 400 }
    );
  }

  const plan = resolvePlanId(session.plan || 'free');
  const canUsePaid = planCanUsePaidModels(plan) || (await userHasWalletBalance(session.userId));
  if (!model.isFree && !canUsePaid) {
    return NextResponse.json(
      {
        error: `"${model.slug}" is a metered model. Upgrade the plan to check it.`,
        code: 'model_upgrade_required',
        requiredPlan: 'pro',
      },
      { status: 402 }
    );
  }

  try {
    const result = await pollVideoStatus(model, jobId);

    return NextResponse.json({
      data: {
        id: jobId,
        model: model.slug,
        status: result.status ?? 'processing',
        ...(result.video ? { video: result.video } : {}),
      },
    });
  } catch {
    return NextResponse.json(
      { error: 'Could not read video job status right now.' },
      { status: 502 }
    );
  }
}
