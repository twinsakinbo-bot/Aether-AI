import { NextRequest, NextResponse } from 'next/server';
import { resolveSession } from '@/lib/auth/session';
import { listConversations, createConversation } from '@/lib/gateway/playground';
import { checkRateLimit } from '@/lib/security/rate-limiter';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * The caller's playground conversations.
 *
 * `GET` lists them and `POST` starts one. The list is what makes the
 * playground a place to work rather than a single prompt box: a user who has
 * run twenty prompts can find the one they wanted.
 */
export async function GET(req: NextRequest) {
  const session = await resolveSession(req);
  if (session.isGuest || !session.userId) {
    return NextResponse.json({ error: 'Sign in to see your conversations.' }, { status: 401 });
  }

  const rateLimit = checkRateLimit(`conversations:read:${session.userId}`, 120, 60_000);
  if (!rateLimit.allowed) {
    return NextResponse.json({ error: 'Too many requests.' }, { status: 429 });
  }

  const conversations = await listConversations(session.userId);
  return NextResponse.json({ data: { conversations } });
}

export async function POST(req: NextRequest) {
  const session = await resolveSession(req);
  if (session.isGuest || !session.userId) {
    return NextResponse.json({ error: 'Sign in to start a conversation.' }, { status: 401 });
  }

  const rateLimit = checkRateLimit(`conversations:write:${session.userId}`, 60, 60_000);
  if (!rateLimit.allowed) {
    return NextResponse.json({ error: 'Too many requests.' }, { status: 429 });
  }

  let body: { title?: string; model?: string; systemPrompt?: string; presetId?: string } = {};
  try {
    const raw: unknown = await req.json();
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      const obj = raw as Record<string, unknown>;
      body = {
        title: typeof obj.title === 'string' ? obj.title : undefined,
        model: typeof obj.model === 'string' ? obj.model : undefined,
        systemPrompt: typeof obj.systemPrompt === 'string' ? obj.systemPrompt : undefined,
        presetId: typeof obj.presetId === 'string' ? obj.presetId : undefined,
      };
    }
  } catch {
    // An empty body is a conversation with no title, which is fine.
  }

  const conversation = await createConversation(session.userId, body);
  if (!conversation) {
    return NextResponse.json({ error: 'The conversation could not be started.' }, { status: 500 });
  }

  return NextResponse.json({ data: { conversation } });
}
