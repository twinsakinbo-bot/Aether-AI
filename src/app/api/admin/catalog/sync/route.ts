import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/gateway/auth';
import { syncCatalog } from '@/lib/gateway/catalog';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Pulls the live model list from every enabled provider and rebuilds the
 * catalogue from it.
 *
 * Duplicates are collapsed, so running this twice does not double the
 * catalogue. The operator runs it after adding a provider, or on a schedule.
 *
 * The response carries a per-provider breakdown, because the totals alone do
 * not say which provider the catalogue is actually serving from.
 */
export async function POST(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) {
    return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
  }

  try {
    const result = await syncCatalog();
    return NextResponse.json({ data: result });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: `The catalogue sync failed: ${(err as Error).message}` },
      { status: 502 }
    );
  }
}
