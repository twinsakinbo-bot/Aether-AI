import { NextResponse } from 'next/server';
import { listProviders } from '@/lib/gateway/providers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * The public provider list.
 *
 * Shows which backends are live so a user can see the redundancy behind the
 * gateway. It never exposes the API key, the internal id, or the priority
 * order, which are operational details.
 */
export async function GET() {
  const providers = await listProviders();

  const visible = providers
    .filter((p) => p.isEnabled)
    .map((p) => ({
      name: p.name,
      display_name: p.displayName,
      type: p.type,
    }));

  return NextResponse.json(
    { object: 'list', data: visible, count: visible.length },
    { headers: { 'Cache-Control': 'public, max-age=300' } }
  );
}
