import { NextRequest, NextResponse } from 'next/server';
import { createHmac } from 'crypto';
import { verifySupabaseToken } from '@/lib/auth/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * A temporary diagnostic for the session verification.
 *
 * Open it from a signed-in browser to see the algorithm of the token the
 * browser is actually sending. It never echoes the token or any part of it.
 */
export async function GET(req: NextRequest) {
  const report: Record<string, unknown> = {};

  const authHeader = req.headers.get('authorization') || '';
  report.hasAuthHeader = authHeader.length > 0;

  const match = authHeader.match(/^Bearer\s+(\S+)$/i);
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

    const claims = await verifySupabaseToken(token);
    report.verified = Boolean(claims);
  }

  // Is the shared-secret path live on this deployment? A token we sign
  // ourselves, with the real secret, verifies only if the HS256 branch is
  // running here.
  const secret = process.env.SUPABASE_JWT_SECRET?.trim();
  report.jwtSecretPresent = Boolean(secret);
  report.jwtSecretLength = secret ? secret.length : 0;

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

  // Is the shared secret the one the project actually signs with? The anon
  // key is an HS256 token issued by the auth server, so if it verifies
  // against the secret, a session token signed the same way will too.
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  report.anonKeyPresent = Boolean(anonKey);
  if (anonKey && secret && secret.length >= 16) {
    const parts = anonKey.split('.');
    if (parts.length === 3) {
      const signature = createHmac('sha256', secret)
        .update(`${parts[0]}.${parts[1]}`)
        .digest('base64url');
      report.anonKeyMatchesJwtSecret = signature === parts[2];
      try {
        const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
        report.anonKeyAlg = header.alg;
      } catch {
        // Not a JWT. The project uses the new key format.
        report.anonKeyIsJwt = false;
      }
    }
  }

  // Is the JWKS path live?
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (base) {
    try {
      const res = await fetch(`${base}/auth/v1/.well-known/jwks.json`, {
        headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '' },
        cache: 'no-store',
        signal: AbortSignal.timeout(5000),
      });
      report.jwksStatus = res.status;
      if (res.ok) {
        const json = (await res.json()) as { keys?: Array<{ kid?: string; alg?: string }> };
        report.jwksKids = (json.keys || []).map((k) => k.kid);
      }
    } catch (err) {
      report.jwksError = (err as Error).message;
    }
  }

  return NextResponse.json(report, { headers: { 'Cache-Control': 'no-store' } });
}
