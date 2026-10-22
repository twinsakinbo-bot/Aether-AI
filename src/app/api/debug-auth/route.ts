import { NextRequest, NextResponse } from 'next/server';
import { createHmac } from 'crypto';
import { verifySupabaseToken } from '@/lib/auth/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * A temporary diagnostic for the session verification.
 *
 * Open this from a signed-in browser. It reports the algorithm of the token
 * the browser is actually sending and whether the server accepts it. It never
 * echoes the token or any part of it.
 */
export async function GET(req: NextRequest) {
  const report: Record<string, unknown> = {};

  const authHeader = req.headers.get('authorization') || '';
  report.hasAuthHeader = authHeader.length > 0;

  const match = authHeader.match(/^Bearer\s+(\S+)$/i);
  report.bearerMatched = Boolean(match);

  const token = match?.[1] || '';
  const parts = token.split('.');
  report.partCount = parts.length;

  if (parts.length === 3) {
    try {
      const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
      report.tokenAlg = header.alg;
      report.tokenKid = header.kid || null;
    } catch {
      report.headerParseFailed = true;
    }

    // Does the real verifier accept the real token?
    const claims = await verifySupabaseToken(token);
    report.verified = Boolean(claims);
    if (claims) {
      report.claimSub = claims.sub;
      report.claimRole = claims.role;
      report.claimAud = claims.aud;
    }
  }

  // The shared secret path, tested with a token we sign ourselves. If this
  // verifies, then a session signed the same way verifies too.
  const secret = process.env.SUPABASE_JWT_SECRET?.trim();
  report.jwtSecretPresent = Boolean(secret);

  if (secret && secret.length >= 16) {
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({
        sub: 'diagnostic',
        exp: Math.floor(Date.now() / 1000) + 300,
        role: 'authenticated',
        aud: 'authenticated',
      })
    ).toString('base64url');
    const signature = createHmac('sha256', secret)
      .update(`${header}.${payload}`)
      .digest('base64url');

    const minted = await verifySupabaseToken(`${header}.${payload}.${signature}`);
    report.selfSignedHs256Verifies = Boolean(minted);
  }

  return NextResponse.json(report, { headers: { 'Cache-Control': 'no-store' } });
}
