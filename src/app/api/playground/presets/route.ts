import { NextRequest, NextResponse } from 'next/server';
import { resolveSession } from '@/lib/auth/session';
import { listPresets, createPreset, deletePreset } from '@/lib/gateway/playground';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * The saved system prompts.
 *
 * A preset is a system prompt the user has saved so they do not have to write
 * it again. It is the difference between trying a model and using it for
 * something.
 */
export async function GET(req: NextRequest) {
  const session = await resolveSession(req);
  if (session.isGuest || !session.userId) {
    return NextResponse.json({ error: 'Sign in to see your presets.' }, { status: 401 });
  }

  const presets = await listPresets(session.userId);
  return NextResponse.json({ data: { presets } });
}

export async function POST(req: NextRequest) {
  const session = await resolveSession(req);
  if (session.isGuest || !session.userId) {
    return NextResponse.json({ error: 'Sign in to save a preset.' }, { status: 401 });
  }

  let body: { name?: string; description?: string; systemPrompt?: string; icon?: string } = {};
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'The request body is not valid JSON.' }, { status: 400 });
  }

  if (!body.name?.trim() || !body.systemPrompt?.trim()) {
    return NextResponse.json(
      { error: 'A preset needs a name and a system prompt.' },
      { status: 400 }
    );
  }

  const preset = await createPreset(session.userId, {
    name: body.name,
    description: body.description,
    systemPrompt: body.systemPrompt,
    icon: body.icon,
  });
  if (!preset) {
    return NextResponse.json({ error: 'The preset could not be saved.' }, { status: 500 });
  }

  return NextResponse.json({ data: { preset } });
}

export async function DELETE(req: NextRequest) {
  const session = await resolveSession(req);
  if (session.isGuest || !session.userId) {
    return NextResponse.json({ error: 'Sign in to manage your presets.' }, { status: 401 });
  }

  const id = req.nextUrl.searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'Which preset?' }, { status: 400 });
  }

  const removed = await deletePreset(session.userId, id);
  if (!removed) {
    return NextResponse.json({ error: 'That preset does not exist.' }, { status: 404 });
  }

  return NextResponse.json({ data: { removed: true } });
}
