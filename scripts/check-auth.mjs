/**
 * Checks that a signed-in session is accepted by the deployed API.
 *
 * The dashboard showed 401 on every authenticated route while the browser was
 * plainly signed in, and the cause was the token verification. This signs up
 * an account, confirms it with the service role key, signs in, and then calls
 * the real routes with the real token. A 200 on all three means the whole
 * chain works: the auth server, the JWKS and shared-secret path, the session
 * resolution, and the routes.
 *
 * Run with: node scripts/check-auth.mjs
 */
import { readFileSync } from 'fs';
import { createHmac } from 'crypto';

const env = readFileSync('.env', 'utf8');
const read = (name) => {
  const match = env.match(new RegExp(`^${name}\\s*=\\s*"?([^"\\r\\n]+)`, 'm'));
  return match ? match[1].trim() : '';
};

const supabaseUrl = read('NEXT_PUBLIC_SUPABASE_URL');
const anonKey = read('NEXT_PUBLIC_SUPABASE_ANON_KEY');
const serviceKey = read('SUPABASE_SERVICE_ROLE_KEY');
const site = process.env.SITE_URL || 'https://obasi-ai.vercel.app';

if (!supabaseUrl || !anonKey) {
  console.error('Supabase is not configured.');
  process.exit(1);
}

const email = `aether.probe.${Date.now()}@gmail.com`;
const password = `Probe-${Date.now()}-Aa1!`;

console.log('site:', site);
console.log('supabase:', supabaseUrl);
console.log('service role key:', serviceKey ? 'present' : 'MISSING (cannot confirm the account)');

// 1. Sign up.
const signUp = await fetch(`${supabaseUrl}/auth/v1/signup`, {
  method: 'POST',
  headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ email, password }),
});
const signUpBody = await signUp.json();
console.log('signup:', signUp.status, signUpBody.access_token ? '(session issued)' : '(no session)');

let token = signUpBody.access_token;

// 2. Confirm the account, because this project requires email confirmation.
if (!token && serviceKey) {
  const listRes = await fetch(`${supabaseUrl}/auth/v1/admin/users?page=1&per_page=200`, {
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
  });
  const list = await listRes.json();
  const target = (list.users || []).find((u) => u.email === email);

  if (target) {
    await fetch(`${supabaseUrl}/auth/v1/admin/users/${target.id}`, {
      method: 'PUT',
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email_confirm: true }),
    });
    console.log('confirmed the account');
  }

  const signIn = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const signInBody = await signIn.json();
  console.log('signin:', signIn.status);
  token = signInBody.access_token;
}

if (!token) {
  console.error('No token. Add SUPABASE_SERVICE_ROLE_KEY to .env to confirm the account.');
  process.exit(1);
}

// 3. What does the token look like?
const header = JSON.parse(Buffer.from(token.split('.')[0], 'base64url').toString('utf8'));
const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
console.log('token alg:', header.alg, '| kid:', header.kid || '(none)', '| aud:', payload.aud);

// 4. The real routes, with the real token.
let failures = 0;
for (const path of ['/api/me', '/api/keys', '/api/usage?days=30&limit=5']) {
  const res = await fetch(`${site}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  const body = await res.text();
  if (res.status !== 200) failures += 1;
  console.log(`${path} -> ${res.status} ${body.slice(0, 200)}`);
}

// 5. The account row, which the sync route creates.
const sync = await fetch(`${site}/api/auth/sync`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
  body: JSON.stringify({}),
});
console.log('/api/auth/sync ->', sync.status, (await sync.text()).slice(0, 160));

console.log(failures === 0 ? '\nAll authenticated routes accepted the token.' : `\n${failures} route(s) rejected the token.`);
process.exitCode = failures === 0 ? 0 : 1;
