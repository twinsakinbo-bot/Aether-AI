import { NextRequest, NextResponse } from 'next/server';
import { AI_CONFIG } from '@/lib/ai/config';
import {
  CHAT_MODEL_CANDIDATES,
  modelDisplayName,
  modelProvider,
} from '@/lib/ai/model-access';
import { checkRateLimit, getClientIp } from '@/lib/security/rate-limiter';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

interface GatewayModel {
  id: string;
}

/**
 * The upstream model list changes rarely, so it is cached in-process. Previously
 * every page load fanned out a live authenticated request to the gateway, which
 * is both slow and an unmetered proxy: anyone could drive unbounded requests at
 * our gateway key by hitting this route in a loop.
 */
const CACHE_TTL_MS = 10 * 60 * 1000;
let cachedIds: Set<string> | null = null;
let cachedAt = 0;
let inFlight: Promise<Set<string> | null> | null = null;

async function fetchAvailableModelIds(gatewayKey: string): Promise<Set<string> | null> {
  if (!gatewayKey) return null;

  if (cachedIds && Date.now() - cachedAt < CACHE_TTL_MS) return cachedIds;

  // Collapse concurrent misses into one upstream request.
  if (inFlight) return inFlight;

  inFlight = (async () => {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const res = await fetch('https://ai-gateway.vercel.sh/v1/models', {
        headers: {
          Authorization: `Bearer ${gatewayKey}`,
          'Content-Type': 'application/json',
        },
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (res.ok) {
        const data = await res.json();
        const list: GatewayModel[] = data.data || [];
        cachedIds = new Set(list.map((m) => m.id));
        cachedAt = Date.now();
        return cachedIds;
      }
    } catch {
      // Fall through to the static candidate list rather than failing.
    }
    return null;
  })();

  try {
    return await inFlight;
  } finally {
    inFlight = null;
  }
}

export async function GET(req: NextRequest) {
  const clientIp = getClientIp(req as unknown as Parameters<typeof getClientIp>[0]);
  const rateLimit = checkRateLimit(`models:${clientIp}`, 60, 60_000);
  if (!rateLimit.allowed) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }

  const gatewayKey = process.env.AI_GATEWAY_API_KEY || AI_CONFIG.gateway.apiKey;
  const availableIds = await fetchAvailableModelIds(gatewayKey);

  // When the upstream list is unavailable, fall back to the full static
  // candidate set. Previously an empty list would be shown when the gateway
  // call failed, which looked to users like no models were available.
  const candidates = CHAT_MODEL_CANDIDATES.filter(
    (c) => !availableIds || availableIds.has(c.id)
  );

  const models = candidates.map((c) => ({
    id: c.id,
    name: modelDisplayName(c.id),
    provider: modelProvider(c.id),
    planRequired: c.planRequired,
    isFree: c.planRequired === 'free',
  }));

  return NextResponse.json(
    {
      object: 'list',
      configured: Boolean(gatewayKey),
      data: models,
    },
    {
      headers: {
        // Shared caches must not serve one plan's gated list to another user.
        'Cache-Control': 'private, max-age=300',
      },
    }
  );
}
