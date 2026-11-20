import { NextRequest, NextResponse } from 'next/server';
import { readStatus } from '@/lib/gateway/status';
import { checkRateLimit, getClientIp } from '@/lib/security/rate-limiter';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export type GatewayHealthState = 'operational' | 'degraded' | 'down';

/**
 * Public lightweight telemetry summary consumed by header status pills.
 *
 * Strictly exposes aggregated gateway metrics only — never upstream
 * supplier names, hosts, or per-provider probes.
 */
export async function GET(req: NextRequest) {
  const clientIp = getClientIp(req as unknown as Parameters<typeof getClientIp>[0]);
  const rateLimit = checkRateLimit(`status:${clientIp}`, 120, 60_000);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: 'Too many requests.' },
      {
        status: 429,
        headers: { 'Retry-After': String(rateLimit.resetSeconds) },
      }
    );
  }

  const status = await readStatus(1);

  const state: GatewayHealthState = !status.healthy
    ? 'down'
    : status.successRate < 0.95
      ? 'degraded'
      : 'operational';

  return NextResponse.json(
    {
      data: {
        state,
        healthy: status.healthy,
        modelsPublished: status.modelsPublished,
        freeModels: status.freeModels,
        requests24h: status.requests24h,
        successRate: status.successRate,
      },
    },
    {
      headers: {
        'Cache-Control': status.healthy
          ? 'public, s-maxage=15, stale-while-revalidate=30'
          : 'no-store',
      },
    }
  );
}
