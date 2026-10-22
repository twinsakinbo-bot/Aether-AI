/**
 * Signs up a throwaway Supabase account and calls the gateway's account route
 * with the real access token.
 *
 * This is the end-to-end check for the dashboard's authentication: a genuine
 * token from the real auth server, verified by the real JWKS path, against the
 * real deployment. It answers the question the browser cannot: is the 401 the
 * client's fault or the server's.
 *
 * Run with: node scripts/check-auth.mjs
 */
import { readFileSync } from 'fs';

const env = readFileSync('.env', 'utf8');
const read = (name) => {
  const match = env.match(new RegExp(`^${name}\\s*=\\s*"?([^"\\r\\n]+)`, 'm'));
  return match ? match[1].trim() : '';
};

const supabaseUrl = read('NEXT_PUBLIC_SUPABASE_URL');
const anonKey = read('NEXT_PUBLIC_SUPABASE_ANON_KEY');
const site = process.env.SITE_URL || 'https://obasi-ai.vercel.app';

const email = `aether.probe.${Date.now()}@gmail.com`;
const password = `Probe-${Date.now()}-Aa1!`;

console.log('supabase url:', supabaseUrl || '(missing)');
console.log('anon key length:', anonKey.length);

if (!supabaseUrl || !anonKey) {
  console.error('Supabase is not configured.');
  process.exit(1);
}

// Sign up.
const signUp = await fetch(`${supabaseUrl}/auth/v1/signup`, {
  method: 'POST',
  headers: {
    apikey: anonKey,
    Authorization: `Bearer ${anonKey}`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({ email, password }),
});

const signUpBody = await signUp.json();
console.log('signup status:', signUp.status);

let token = signUpBody.access_token;

// A new account may need to confirm its email before it can sign in.
if (!token) {
  // Email confirmation is required on this project, so a fresh account has no
  // session yet. The service role key can confirm it and issue one.
  const serviceKey = read('SUPABASE_SERVICE_ROLE_KEY');

  if (serviceKey) {
    const usersRes = await fetch(
      `${supabaseUrl}/auth/v1/admin/users?page=1&per_page=200`,
      { headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` } }
    );
    const users = await usersRes.json();
    const list = Array.isArray(users.users) ? users.users : [];
    const target = list.find((u) => u.email === email);

    if (target) {
      const confirmRes = await fetch(
        `${supabaseUrl}/auth/v1/admin/users/${target.id}`,
        {
          method: 'PUT',
          headers: {
            apikey: serviceKey,
            Authorization: `Bearer ${serviceKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ email_confirm: true }),
        }
      );
      console.log('confirm status:', confirmRes.status);
    } else {
      console.log('the new user was not found in the admin list');
    }

    const signIn = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email, password }),
    });
    const signInBody = await signIn.json();
    console.log('signin after confirm:', signIn.status);
    token = signInBody.access_token;
  }
}

if (!token) {
  console.error('Could not get a token:', JSON.stringify(signUpBody).slice(0, 300));
  process.exit(1);
}

console.log('token acquired, length', token.length);

// The user row has to exist for the session to resolve to an account.
const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
console.log('token sub:', claims.sub, '| aud:', claims.aud, '| alg:', JSON.parse(Buffer.from(token.split('.')[0], 'base64url').toString('utf8')).alg);

// Give the auth server a moment to propagate the new user.
await new Promise((resolve) => setTimeout(resolve, 2500));

for (const path of ['/api/me', '/api/keys', '/api/usage?days=30&limit=5']) {
  const res = await fetch(`${site}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const body = await res.text();
  console.log(`${path} -> ${res.status} ${body.slice(0, 220)}`);
}
