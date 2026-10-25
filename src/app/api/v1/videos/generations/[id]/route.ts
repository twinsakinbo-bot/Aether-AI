import { NextRequest, NextResponse } from 'next/server';
import { authenticateGatewayClient } from '@/lib/gateway/auth';
import { resolveModel } from '@/lib/gateway/router';
import { pollVideoStatus } from '@/lib/gateway/router';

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
      { error: { message: 'A valid API key is required.', type: 'invalid_request_error' } },
      { status: 401 }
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

  const modelSlug = req.nextUrl.searchParams.get('model') || '';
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
    return NextResponse.json(
      {
        id: jobId,
        object: 'video.generation',
        model: model.slug,
        status: 'processing',
        note: (err as Error).message,
      },
      { status: 200 }
    );
  }
}
