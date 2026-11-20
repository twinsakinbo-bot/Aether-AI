import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { generateKeyPairSync, sign } from 'crypto';
import { readFileSync } from 'fs';
import path from 'path';

import { effectivePlanFor } from '@/lib/billing/plans';
import { verifySupabaseToken } from '@/lib/auth/session';
import {
  buildPromptFingerprint,
  isCacheableRequest,
  clearPromptCache,
} from '@/lib/gateway/prompt-cache';
import { toOpenAITools, toOpenAIToolChoice } from '@/lib/ai/tool-schema';
import { validateProviderApiUrl, modelsUrl } from '@/lib/gateway/providers';
import { buildUptimeStrip } from '@/lib/gateway/status';

const repoRoot = path.resolve(__dirname, '..');

describe('Subscription expiry enforcement (effectivePlanFor)', () => {
  it('downgrades expired paid plans to free', () => {
    const expired = new Date(Date.now() - 60_000);
    expect(effectivePlanFor('pro', expired)).toBe('free');
    expect(effectivePlanFor('starter', expired)).toBe('free');
    expect(effectivePlanFor('ultra', expired)).toBe('free');
  });

  it('keeps active unexpired paid plans intact', () => {
    const future = new Date(Date.now() + 86_400_000);
    expect(effectivePlanFor('pro', future)).toBe('pro');
    expect(effectivePlanFor('starter', future)).toBe('starter');
    expect(effectivePlanFor('pro', null)).toBe('pro');
  });

  it('always returns free for free or unknown plans', () => {
    expect(effectivePlanFor('free', null)).toBe('free');
    expect(effectivePlanFor(null, null)).toBe('free');
  });
});

describe('Local ECDSA ES256 JWT verification', () => {
  const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const originalSecret = process.env.SUPABASE_JWT_SECRET;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    delete process.env.SUPABASE_JWT_SECRET;
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://es256-test.supabase.co';
  });

  afterEach(() => {
    if (originalUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
    if (originalSecret === undefined) delete process.env.SUPABASE_JWT_SECRET;
    else process.env.SUPABASE_JWT_SECRET = originalSecret;
    globalThis.fetch = originalFetch;
  });

  it('accepts a valid ES256 JWT verified against JWKS and rejects tampered tokens', async () => {
    const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const jwk = publicKey.export({ format: 'jwk' }) as Record<string, unknown>;
    const kid = 'es256-test-kid';

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/auth/v1/.well-known/jwks.json')) {
        return new Response(JSON.stringify({ keys: [{ ...jwk, kid, use: 'sig', alg: 'ES256' }] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('unauthorized', { status: 401 });
    }) as typeof fetch;

    const header = Buffer.from(JSON.stringify({ alg: 'ES256', typ: 'JWT', kid })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({
        sub: 'es256-user-1',
        email: 'es256@example.com',
        role: 'authenticated',
        aud: 'authenticated',
        exp: Math.floor(Date.now() / 1000) + 3600,
      })
    ).toString('base64url');

    const sig = sign('sha256', Buffer.from(`${header}.${payload}`), {
      key: privateKey,
      dsaEncoding: 'ieee-p1363',
    }).toString('base64url');

    const validToken = `${header}.${payload}.${sig}`;
    const claims = await verifySupabaseToken(validToken);
    expect(claims).not.toBeNull();
    expect(claims?.sub).toBe('es256-user-1');
    expect(claims?.email).toBe('es256@example.com');

    // Tampering with payload must fail verification
    const tamperedPayload = Buffer.from(
      JSON.stringify({
        sub: 'es256-admin',
        email: 'admin@example.com',
        role: 'authenticated',
        aud: 'authenticated',
        exp: Math.floor(Date.now() / 1000) + 3600,
      })
    ).toString('base64url');
    const rejected = await verifySupabaseToken(`${header}.${tamperedPayload}.${sig}`);
    expect(rejected).toBeNull();
  });
});

describe('Prompt cache tenant & parameter isolation', () => {
  beforeEach(() => {
    clearPromptCache();
  });

  it('isolates fingerprints by userId, images, topP, and toolChoice', () => {
    const msgs = [{ role: 'user' as const, content: 'Summarize this' }];
    const fpUserA = buildPromptFingerprint('aether-test', msgs, { userId: 'user-a', temperature: 0 });
    const fpUserB = buildPromptFingerprint('aether-test', msgs, { userId: 'user-b', temperature: 0 });
    expect(fpUserA).not.toBe(fpUserB);

    const fpTopP1 = buildPromptFingerprint('aether-test', msgs, { userId: 'user-a', topP: 0.9 });
    const fpTopP2 = buildPromptFingerprint('aether-test', msgs, { userId: 'user-a', topP: 0.5 });
    expect(fpTopP1).not.toBe(fpTopP2);

    const fpToolAuto = buildPromptFingerprint('aether-test', msgs, { userId: 'user-a', toolChoice: 'auto' });
    const fpToolNone = buildPromptFingerprint('aether-test', msgs, { userId: 'user-a', toolChoice: 'none' });
    expect(fpToolAuto).not.toBe(fpToolNone);

    const fpImg1 = buildPromptFingerprint('aether-test', msgs, {
      userId: 'user-a',
      images: ['data:image/png;base64,AAA'],
    });
    const fpImg2 = buildPromptFingerprint('aether-test', msgs, {
      userId: 'user-a',
      images: ['data:image/png;base64,BBB'],
    });
    expect(fpImg1).not.toBe(fpImg2);
  });

  it('marks requests with images as non-cacheable', () => {
    expect(isCacheableRequest({ temperature: 0, hasImages: true })).toBe(false);
    expect(isCacheableRequest({ cache: true, hasImages: true })).toBe(false);
    expect(isCacheableRequest({ temperature: 0, hasImages: false })).toBe(true);
  });
});

describe('Tool schema & tool_choice translation', () => {
  it('translates Anthropic tool_choice variants to OpenAI wire format', () => {
    expect(toOpenAIToolChoice({ type: 'auto' })).toBe('auto');
    expect(toOpenAIToolChoice({ type: 'any' })).toBe('required');
    expect(toOpenAIToolChoice({ type: 'none' })).toBe('none');
    expect(toOpenAIToolChoice({ type: 'tool', name: 'get_weather' })).toEqual({
      type: 'function',
      function: { name: 'get_weather' },
    });
    expect(toOpenAIToolChoice('required')).toBe('required');
    expect(toOpenAIToolChoice('bogus')).toBeUndefined();
  });

  it('rejects array parameter schemas and falls back to object schema', () => {
    const tools = toOpenAITools([
      { name: 'bad_schema', parameters: ['not', 'an', 'object'] },
    ]);
    expect(tools).toHaveLength(1);
    expect(tools?.[0].function.parameters).toEqual({ type: 'object', properties: {} });
  });
});

describe('Provider URL SSRF validation & modelsUrl normalization', () => {
  it('rejects loopback, private RFC1918, cloud metadata, credentials, and non-HTTP schemes', () => {
    expect(validateProviderApiUrl('http://127.0.0.1:8080/v1').valid).toBe(false);
    expect(validateProviderApiUrl('http://localhost/v1').valid).toBe(false);
    expect(validateProviderApiUrl('http://169.254.169.254/latest/meta-data').valid).toBe(false);
    expect(validateProviderApiUrl('http://10.0.0.1/v1').valid).toBe(false);
    expect(validateProviderApiUrl('http://192.168.1.50/v1').valid).toBe(false);
    expect(validateProviderApiUrl('http://[::1]/v1').valid).toBe(false);
    expect(validateProviderApiUrl('file:///etc/passwd').valid).toBe(false);
    expect(validateProviderApiUrl('https://user:pass@api.example.com/v1').valid).toBe(false);
    expect(validateProviderApiUrl('https://api.openai.com/v1').valid).toBe(true);
  });

  it('strips /chat/completions before computing /models URLs', () => {
    expect(modelsUrl('https://api.groq.com/openai/v1/chat/completions')).toBe(
      'https://api.groq.com/openai/v1/models'
    );
    expect(modelsUrl('https://router.huggingface.co/v1/chat/completions')).toBe(
      'https://router.huggingface.co/v1/models'
    );
    expect(modelsUrl('https://gen.pollinations.ai/v1/chat/completions')).toBe(
      'https://gen.pollinations.ai/v1/models'
    );
  });
});

describe('Status 24h uptime strip boundary handling', () => {
  it('captures requests in the current hour slot (idx === 23) including exact now', () => {
    const now = Date.now();
    const strip = buildUptimeStrip(
      [
        { status: 'FAILURE', createdAt: new Date(now) },
        { status: 'FAILURE', createdAt: new Date(now - 5 * 60_000) },
      ],
      now
    );
    expect(strip).toHaveLength(24);
    expect(strip[23].requests).toBe(2);
    expect(strip[23].errors).toBe(2);
    expect(strip[23].status).toBe('error');
    expect(strip[22].requests).toBe(0);
  });
});

describe('Security source invariants', () => {
  it('/api/auth/sync never trusts body.email for account or admin role elevation', () => {
    const src = readFileSync(path.join(repoRoot, 'src/app/api/auth/sync/route.ts'), 'utf8');
    expect(src).not.toContain('body.email');
  });

  it('no hardcoded NOWPayments or Telegram secrets remain in source', () => {
    const subs = readFileSync(path.join(repoRoot, 'src/lib/billing/subscriptions.ts'), 'utf8');
    const tg = readFileSync(path.join(repoRoot, 'src/app/api/telegram/webhook/route.ts'), 'utf8');
    expect(subs).not.toContain('G6F5');
    expect(tg).not.toContain('AAH');
  });

  it('ImageStudio does not fall back to direct image.pollinations.ai URLs', () => {
    const src = readFileSync(path.join(repoRoot, 'src/components/gateway/ImageStudio.tsx'), 'utf8');
    expect(src).not.toContain('pollinations.ai');
  });
});
