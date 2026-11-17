import { timingSafeEqual } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { runGlobalHealthProbe } from '@/lib/gateway/health-probe';
import { syncCatalog } from '@/lib/gateway/catalog';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function extractProvidedSecret(req: NextRequest): string | null {
  const auth = req.headers.get('authorization');
  if (auth) {
    const match = auth.match(/^Bearer\s+(.+)$/i);
    if (match?.[1]) return match[1].trim();
  }

  const headerSecret = req.headers.get('x-cron-secret');
  if (headerSecret) return headerSecret.trim();

  return null;
}

function constantTimeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/**
 * Scheduled gateway maintenance route.
 *
 * Probes enabled upstream providers (warming circuit breakers and health state)
 * and synchronises the deduplicated model catalogue. Secured in constant time
 * against `CRON_SECRET` and strictly emits aggregate counts without supplier names.
 */
async function handleCronSync(req: NextRequest) {
  const configuredSecret = process.env.CRON_SECRET?.trim() || '';
  if (!configuredSecret) {
    return NextResponse.json(
      { error: 'CRON_SECRET is not configured on this deployment.' },
      { status: 503 }
    );
  }

  const provided = extractProvidedSecret(req);
  if (!provided || !constantTimeEquals(provided, configuredSecret)) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }

  const startedAt = Date.now();
  try {
    const reports = await runGlobalHealthProbe();
    const catalogResult = await syncCatalog();

    const healthy = reports.filter((r) => r.status === 'HEALTHY').length;
    const degraded = reports.filter((r) => r.status === 'DEGRADED').length;
    const down = reports.filter((r) => r.status === 'DOWN').length;
    const providersTotal = catalogResult.perProvider.length;
    const providersReachable = catalogResult.perProvider.filter((p) => p.reachable).length;

    return NextResponse.json({
      ok: true,
      syncedAt: new Date().toISOString(),
      durationMs: Date.now() - startedAt,
      probe: {
        total: reports.length,
        healthy,
        degraded,
        down,
      },
      catalog: {
        added: catalogResult.added,
        updated: catalogResult.updated,
        disabled: catalogResult.disabled,
        providersTotal,
        providersReachable,
      },
    });
  } catch {
    return NextResponse.json(
      { error: 'Scheduled gateway sync encountered an upstream failure.' },
      { status: 502 }
    );
  }
}

export async function GET(req: NextRequest) {
  return handleCronSync(req);
}

export async function POST(req: NextRequest) {
  return handleCronSync(req);
}
