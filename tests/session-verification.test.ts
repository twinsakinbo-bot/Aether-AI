import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createHmac } from 'crypto';
import { readFileSync } from 'fs';
import path from 'path';
import { verifySupabaseToken } from '@/lib/auth/session';

const repoRoot = path.resolve(__dirname, '..');

/**
 * Session token verification.
 *
 * A Supabase project signs its session tokens with either an asymmetric key
 * it publishes at the JWKS endpoint, or a shared secret. The verification
 * only handled the asymmetric case, so a project on the shared secret scheme
 * answered 401 to every authenticated route while the browser was plainly
 * signed in. The symptom looks identical to a broken client, which is why
 * the two schemes are pinned here.
 */

const SECRET = 'a-shared-secret-that-is-long-enough-to-be-used';

/** Mints a token the way an auth server would. */
function mint(payload: Record<string, unknown>, secret = SECRET, alg = 'HS256'): string {
  const header = Buffer.from(JSON.stringify({ alg, typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${signature}`;
}

function validPayload(overrides: Record<string, unknown> = {}) {
  return {
    sub: 'user-123',
    exp: Math.floor(Date.now() / 1000) + 3600,
    role: 'authenticated',
    aud: 'authenticated',
    email: 'someone@example.com',
    ...overrides,
  };
}

const originalSecret = process.env.SUPABASE_JWT_SECRET;

beforeEach(() => {
  process.env.SUPABASE_JWT_SECRET = SECRET;
});

afterEach(() => {
  if (originalSecret === undefined) delete process.env.SUPABASE_JWT_SECRET;
  else process.env.SUPABASE_JWT_SECRET = originalSecret;
});

describe('a token signed with the shared secret', () => {
  it('is accepted', async () => {
    const claims = await verifySupabaseToken(mint(validPayload()));

    expect(claims).not.toBeNull();
    expect(claims?.sub).toBe('user-123');
    expect(claims?.email).toBe('someone@example.com');
  });

  it('is rejected when it was signed with a different secret', async () => {
    const token = mint(validPayload(), 'a-different-secret-of-sufficient-length');
    expect(await verifySupabaseToken(token)).toBeNull();
  });

  it('is rejected when the project has no secret configured', async () => {
    delete process.env.SUPABASE_JWT_SECRET;
    expect(await verifySupabaseToken(mint(validPayload()))).toBeNull();
  });

  it('is rejected when the secret is too short to be one', async () => {
    process.env.SUPABASE_JWT_SECRET = 'short';
    expect(await verifySupabaseToken(mint(validPayload()))).toBeNull();
  });

  it('is rejected when it has expired', async () => {
    const token = mint(validPayload({ exp: Math.floor(Date.now() / 1000) - 60 }));
    expect(await verifySupabaseToken(token)).toBeNull();
  });

  it('is rejected when the payload has been tampered with', async () => {
    const token = mint(validPayload());
    const [header, , signature] = token.split('.');
    const forged = Buffer.from(
      JSON.stringify(validPayload({ sub: 'someone-else' }))
    ).toString('base64url');
    expect(await verifySupabaseToken(`${header}.${forged}.${signature}`)).toBeNull();
  });

  it('is rejected when the signature has been tampered with', async () => {
    const token = mint(validPayload());
    const [header, body, signature] = token.split('.');
    // The first character of the signature carries the top bits of the first
    // byte, so changing it always changes the signature. The last character
    // cannot be used here: a 32-byte signature is 43 base64url characters
    // long, so the last one holds only two significant bits and the rest is
    // discarded when the value is decoded.
    const flipped = (signature[0] === 'A' ? 'B' : 'A') + signature.slice(1);
    expect(await verifySupabaseToken(`${header}.${body}.${flipped}`)).toBeNull();
  });
});

describe('a token that is not a JWT at all', () => {
  it('is rejected', async () => {
    expect(await verifySupabaseToken('')).toBeNull();
    expect(await verifySupabaseToken('not-a-token')).toBeNull();
    expect(await verifySupabaseToken('a.b')).toBeNull();
  });

  it('rejects the "none" algorithm', async () => {
    // A token with no signature must never be accepted.
    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const body = Buffer.from(JSON.stringify(validPayload())).toString('base64url');
    expect(await verifySupabaseToken(`${header}.${body}.`)).toBeNull();
  });

  it('rejects an unknown algorithm', async () => {
    const token = mint(validPayload(), SECRET, 'XX999');
    expect(await verifySupabaseToken(token)).toBeNull();
  });
});

describe('the shared secret is never sent to the browser', () => {
  it('is not a public environment variable', () => {
    const example = readFileSync(path.join(repoRoot, 'src/lib/auth/session.ts'), 'utf8');
    // It must only ever be read on the server, never inlined into the client
    // bundle by being NEXT_PUBLIC_.
    expect(example).not.toMatch(/NEXT_PUBLIC_SUPABASE_JWT_SECRET/);
  });
});
