import { NextRequest, NextResponse } from 'next/server';
import { resolveSession } from '@/lib/auth/session';
import { createApiKey, listApiKeys, revokeApiKey, updateApiKeyBudget } from '@/lib/gateway/keys';
import { getClientIp, checkRateLimit } from '@/lib/security/rate-limiter';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * A user's gateway API keys.
 *
 * Creating a key is rate limited per user, because a script that creates keys
 * in a loop would fill the table and make the dashboard unusable.
 */
export async function GET(req: NextRequest) {
  const session = await resolveSession(req);
  if (session.isGuest || !session.userId) {
    return NextResponse.json({ error: 'Sign in to manage your API keys.' }, { status: 401 });
  }

  const keys = await listApiKeys(session.userId);
  return NextResponse.json({ data: keys });
}

export async function POST(req: NextRequest) {
  const session = await resolveSession(req);
  if (session.isGuest || !session.userId) {
    return NextResponse.json({ error: 'Sign in to create an API key.' }, { status: 401 });
  }

  const clientIp = getClientIp(req as unknown as Parameters<typeof getClientIp>[0]);
  const rateLimit = checkRateLimit(`key-create:${session.userId}:${clientIp}`, 10, 60_000);

  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: `Too many keys created. Try again in ${rateLimit.resetSeconds} seconds.` },
      { status: 429 }
    );
  }

  let body: { name?: string; budgetTokens?: number | null };
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const name = (body.name || '').trim();
  if (name.length > 80) {
    return NextResponse.json({ error: 'That key name is too long.' }, { status: 400 });
  }

  const budgetTokens =
    typeof body.budgetTokens === 'number' && Number.isFinite(body.budgetTokens) && body.budgetTokens > 0
      ? Math.floor(body.budgetTokens)
      : null;

  try {
    const created = await createApiKey(session.userId, name || 'Default key', null, budgetTokens);
    return NextResponse.json(
      {
        data: {
          id: created.id,
          name: created.name,
          keyPrefix: created.keyPrefix,
          createdAt: created.createdAt,
          planOverride: created.planOverride,
          // Shown once. It is not stored anywhere in plaintext.
          key: created.plaintext,
        },
      },
      { status: 201 }
    );
  } catch {
    return NextResponse.json({ error: 'The key could not be created.' }, { status: 500 });
  }
}

/** Updates an active key's monthly token budget cap. */
export async function PATCH(req: NextRequest) {
  const session = await resolveSession(req);
  if (session.isGuest || !session.userId) {
    return NextResponse.json({ error: 'Sign in to manage your API keys.' }, { status: 401 });
  }

  const clientIp = getClientIp(req as unknown as Parameters<typeof getClientIp>[0]);
  const rateLimit = checkRateLimit(`key-update:${session.userId}:${clientIp}`, 30, 60_000);

  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: `Too many key updates. Try again in ${rateLimit.resetSeconds} seconds.` },
      { status: 429 }
    );
  }

  let body: { id?: unknown; budgetTokens?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  const id = typeof body.id === 'string' ? body.id.trim() : '';
  if (!id) {
    return NextResponse.json({ error: 'A key id is required.' }, { status: 400 });
  }

  let budgetTokens: number | null = null;
  if (body.budgetTokens !== null && body.budgetTokens !== undefined) {
    if (
      typeof body.budgetTokens !== 'number' ||
      !Number.isFinite(body.budgetTokens) ||
      body.budgetTokens < 1 ||
      body.budgetTokens > 1_000_000_000
    ) {
      return NextResponse.json(
        { error: 'Monthly budget must be null or between 1 and 1,000,000,000 tokens.' },
        { status: 400 }
      );
    }
    budgetTokens = Math.floor(body.budgetTokens);
  }

  try {
    const updated = await updateApiKeyBudget(session.userId, id, budgetTokens);
    if (!updated) {
      return NextResponse.json(
        { error: 'That key was not found or has already been revoked.' },
        { status: 404 }
      );
    }
    return NextResponse.json({ data: updated });
  } catch {
    return NextResponse.json({ error: 'The key budget could not be updated.' }, { status: 500 });
  }
}

/** Revokes a key. */
export async function DELETE(req: NextRequest) {
  const session = await resolveSession(req);
  if (session.isGuest || !session.userId) {
    return NextResponse.json({ error: 'Sign in to manage your API keys.' }, { status: 401 });
  }

  const id = req.nextUrl.searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'A key id is required.' }, { status: 400 });
  }

  const revoked = await revokeApiKey(session.userId, id);
  if (!revoked) {
    return NextResponse.json({ error: 'That key was not found.' }, { status: 404 });
  }

  return NextResponse.json({ data: { id, revoked: true } });
}
