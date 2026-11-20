import { NextRequest, NextResponse } from 'next/server';
import { resolveSession } from '@/lib/auth/session';
import {
  createApiKey,
  listApiKeys,
  revokeApiKey,
  updateApiKeyBudget,
  MAX_KEY_BUDGET_TOKENS,
} from '@/lib/gateway/keys';
import { checkRateLimit } from '@/lib/security/rate-limiter';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_ACTIVE_KEYS_PER_USER = 25;

function parseValidatedBudget(raw: unknown): { ok: true; value: number | null } | { ok: false; error: string } {
  if (raw === null || raw === undefined) return { ok: true, value: null };
  if (
    typeof raw !== 'number' ||
    !Number.isFinite(raw) ||
    !Number.isInteger(raw) ||
    raw < 1 ||
    raw > MAX_KEY_BUDGET_TOKENS
  ) {
    return {
      ok: false,
      error: `Monthly budget must be null or an integer between 1 and ${MAX_KEY_BUDGET_TOKENS.toLocaleString('en-US')} tokens.`,
    };
  }
  return { ok: true, value: raw };
}

/**
 * A user's gateway API keys.
 */
export async function GET(req: NextRequest) {
  const session = await resolveSession(req);
  if (session.isGuest || !session.userId) {
    return NextResponse.json({ error: 'Sign in to manage your API keys.' }, { status: 401 });
  }

  const rateLimit = checkRateLimit(`key-list:${session.userId}`, 60, 60_000);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: `Too many requests. Try again in ${rateLimit.resetSeconds} seconds.` },
      { status: 429 }
    );
  }

  try {
    const keys = await listApiKeys(session.userId);
    return NextResponse.json({ data: keys });
  } catch {
    return NextResponse.json({ error: 'Could not load API keys right now.' }, { status: 503 });
  }
}

export async function POST(req: NextRequest) {
  const session = await resolveSession(req);
  if (session.isGuest || !session.userId) {
    return NextResponse.json({ error: 'Sign in to create an API key.' }, { status: 401 });
  }

  const rateLimit = checkRateLimit(`key-create:${session.userId}`, 10, 60_000);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: `Too many keys created. Try again in ${rateLimit.resetSeconds} seconds.` },
      { status: 429 }
    );
  }

  let parsed: unknown;
  try {
    parsed = await req.json();
  } catch {
    parsed = {};
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
  const body = parsed as { name?: unknown; budgetTokens?: unknown };

  if (body.name !== undefined && body.name !== null && typeof body.name !== 'string') {
    return NextResponse.json({ error: 'Key name must be a string.' }, { status: 400 });
  }
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (name.length > 80) {
    return NextResponse.json({ error: 'That key name is too long.' }, { status: 400 });
  }

  const budgetCheck = parseValidatedBudget(body.budgetTokens);
  if (!budgetCheck.ok) {
    return NextResponse.json({ error: budgetCheck.error }, { status: 400 });
  }

  try {
    const existingKeys = await listApiKeys(session.userId);
    const activeCount = existingKeys.filter((k) => !k.revokedAt).length;
    if (activeCount >= MAX_ACTIVE_KEYS_PER_USER) {
      return NextResponse.json(
        { error: `Maximum of ${MAX_ACTIVE_KEYS_PER_USER} active API keys reached. Revoke an unused key first.` },
        { status: 400 }
      );
    }

    const created = await createApiKey(session.userId, name || 'Default key', null, budgetCheck.value);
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

  const rateLimit = checkRateLimit(`key-update:${session.userId}`, 30, 60_000);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: `Too many key updates. Try again in ${rateLimit.resetSeconds} seconds.` },
      { status: 429 }
    );
  }

  let parsed: unknown;
  try {
    parsed = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
  const body = parsed as { id?: unknown; budgetTokens?: unknown };

  const id = typeof body.id === 'string' ? body.id.trim() : '';
  if (!id) {
    return NextResponse.json({ error: 'A key id is required.' }, { status: 400 });
  }

  const budgetCheck = parseValidatedBudget(body.budgetTokens);
  if (!budgetCheck.ok) {
    return NextResponse.json({ error: budgetCheck.error }, { status: 400 });
  }

  try {
    const updated = await updateApiKeyBudget(session.userId, id, budgetCheck.value);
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

  const rateLimit = checkRateLimit(`key-delete:${session.userId}`, 30, 60_000);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: `Too many requests. Try again in ${rateLimit.resetSeconds} seconds.` },
      { status: 429 }
    );
  }

  const id = (req.nextUrl.searchParams.get('id') || '').trim();
  if (!id) {
    return NextResponse.json({ error: 'A key id is required.' }, { status: 400 });
  }

  try {
    const revoked = await revokeApiKey(session.userId, id);
    if (!revoked) {
      return NextResponse.json({ error: 'That key was not found.' }, { status: 404 });
    }

    return NextResponse.json({ data: { id, revoked: true } });
  } catch {
    return NextResponse.json({ error: 'The key could not be revoked.' }, { status: 500 });
  }
}
