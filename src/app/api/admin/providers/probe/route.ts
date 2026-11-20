import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/gateway/auth';
import { runGlobalHealthProbe, getProviderHealthStatus } from '@/lib/gateway/health-probe';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) {
    return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
  }

  const force = req.nextUrl.searchParams.get('force') === '1';
  if (force) {
    const reports = await runGlobalHealthProbe(true);
    return NextResponse.json({ data: reports });
  }

  const status = await getProviderHealthStatus();
  return NextResponse.json({ data: status });
}
