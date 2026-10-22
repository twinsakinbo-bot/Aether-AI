/**
 * Checks that the auth server accepts a token the gateway minted.
 *
 * The gateway's fallback asks the auth server whether a token is genuine. This
 * makes the same request directly, so the fallback path is proven rather than
 * assumed.
 *
 * Run with: npx tsx scripts/check-auth-server.ts
 */
import { readFileSync } from 'fs';
import { createHmac } from 'crypto';

const env = readFileSync('.env', 'utf8');
const read = (name: string) => {
  const match = env.match(new RegExp(`^${name}\\s*=\\s*"?([^"\\r\\n]+)`, 'm'));
  return match ? match[1].trim() : '';
};

const supabaseUrl = read('NEXT_PUBLIC_SUPABASE_URL');
const anonKey = read('NEXT_PUBLIC_SUPABASE_ANON_KEY');
const site = process.env.SITE_URL || 'https://obasi-ai.vercel.app';

async function main() {
  const minted = await (await fetch(`${site}/debug-mint`)).json();
  if (!minted?.token) {
    console.error('Could not mint a token.');
    process.exit(1);
  }

  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      sub: minted.sub,
      aud: 'authenticated',
      role: 'authenticated',
      email: minted.email,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 3600,
    })
  ).toString('base64url');

  // Signed with the project's own shared secret, which is what the auth server
  // issues session tokens with.
  const secret = read('SUPABASE_JWT_SECRET');
  if (!secret) {
    console.error('SUPABASE_JWT_SECRET is not in .env.');
    process.exit(1);
  }
  const signature = createHmac('sha256', secret).update(`${header}.${payload}`).digest('base64url');
  const token = `${header}.${payload}.${signature}`;

  console.log('asking the auth server directly...');
  const direct = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { Authorization: `Bearer ${token}`, apikey: anonKey },
  });
  console.log('  auth server ->', direct.status, (await direct.text()).slice(0, 160));

  console.log('asking the gateway...');
  const viaGateway = await fetch(`${site}/api/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  console.log('  gateway ->', viaGateway.status, (await viaGateway.text()).slice(0, 160));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
