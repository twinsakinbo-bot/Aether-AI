import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { AI_CONFIG } from '@/lib/ai/config';
import { resolveSession } from '@/lib/auth/session';
import { checkRateLimit, getClientIp } from '@/lib/security/rate-limiter';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Provider health + event feed.
 *
 * This endpoint was completely unauthenticated and returned, to anyone who asked:
 *   - which providers are configured and which API keys are missing
 *   - the exact model id in use
 *   - `ProviderEvent` rows including raw `errorMessage` text straight from
 *     upstream providers
 *
 * That is a free reconnaissance endpoint: it tells an attacker which credentials
 * are absent, which provider to hammer, and leaks internal error strings. On a
 * public deployment it is a standing invitation to abuse the fallback chain.
 *
 * Now gated three ways:
 *   1. Rate limited, so it cannot be polled.
 *   2. Requires an authenticated account (guests get 401).
 *   3. Requires ADMIN_EMAILS membership for the detailed event feed; ordinary
 *      signed-in users get a redacted, aggregate-only summary instead.
 *
 * Raw upstream error text is never returned to a non-admin, and is truncated
 * even for admins so a provider cannot inject arbitrary content into the UI.
 */

const ADMIN_EMAILS = (process.env.ADMIN_EMAILS ?? '')
  .split(',')
  .map((e) => e.trim().toLowerCase())
  .filter(Boolean);

function isAdmin(email: string | null | undefined): boolean {
  if (!email) return false;
  return ADMIN_EMAILS.includes(email.trim().toLowerCase());
}

/** Never echo a raw upstream error to a client; keep it for logs only. */
function summarizeError(message: string | null): string | null {
  if (!message) return null;
  const firstLine = message.split('\n')[0];
  return firstLine.length > 160 ? `${firstLine.slice(0, 157)}...` : firstLine;
}

export async function GET(req: NextRequest) {
  try {
    const clientIp = getClientIp(req as unknown as Parameters<typeof getClientIp>[0]);
    const rateLimit = checkRateLimit(`diagnostics:${clientIp}`, 10, 60_000);
    if (!rateLimit.allowed) {
      return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
    }

    const session = await resolveSession(req);

    if (!session.userId) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      );
    }

    // Which credentials are present is itself sensitive, so a non-admin only
    // ever learns whether the deployment is serving, not the topology.
    const gatewayAvailable = Boolean(
      (process.env.AI_GATEWAY_API_KEY || AI_CONFIG.gateway.apiKey || '').trim()
    );
    const anyProviderAvailable = gatewayAvailable || [
      AI_CONFIG.groq.apiKey,
      AI_CONFIG.cerebras.apiKey,
      AI_CONFIG.openrouter.apiKey,
    ].some((k) => k && k.trim().length > 0);

    const admin = isAdmin(session.email);
    const period = new Date().toISOString().slice(0, 10);

    const [totalRequests, fallbacksTriggered, failuresToday] = await Promise.all([
      prisma.providerEvent.count(),
      prisma.providerEvent.count({ where: { fallbackTriggered: true } }),
      prisma.providerEvent.count({
        where: { status: 'FAILURE', createdAt: { gte: new Date(period) } },
      }),
    ]);

    const metrics = {
      totalRequests,
      fallbacksTriggered,
      failuresToday,
    };

    if (!admin) {
      return NextResponse.json({
        healthy: anyProviderAvailable,
        metrics,
        detail: 'Full provider telemetry is restricted to administrators.',
      });
    }

    const recentEvents = await prisma.providerEvent.findMany({
      take: 20,
      orderBy: { createdAt: 'desc' },
      select: {
        provider: true,
        model: true,
        status: true,
        statusCode: true,
        latencyMs: true,
        fallbackTriggered: true,
        errorMessage: true,
        createdAt: true,
      },
    });

    return NextResponse.json({
      healthy: anyProviderAvailable,
      health: {
        gateway: { configured: gatewayAvailable, model: AI_CONFIG.gateway.model },
        groq: { configured: Boolean(AI_CONFIG.groq.apiKey?.trim()) },
        cerebras: { configured: Boolean(AI_CONFIG.cerebras.apiKey?.trim()) },
        openrouter: { configured: Boolean(AI_CONFIG.openrouter.apiKey?.trim()) },
      },
      metrics,
      recentEvents: recentEvents.map((e) => ({
        ...e,
        errorMessage: summarizeError(e.errorMessage),
      })),
    });
  } catch (err: unknown) {
    // Do not return err.message: a DB or provider error string can contain
    // connection details and credentials.
    console.error('[Diagnostics] failed:', (err as Error).message);
    return NextResponse.json({ error: 'Diagnostics unavailable' }, { status: 500 });
  }
}
