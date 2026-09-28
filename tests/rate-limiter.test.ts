import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  checkRateLimit,
  resetRateLimits,
  rateLimitSize,
  getClientIp,
} from '@/lib/security/rate-limiter';

function req(opts: {
  headers?: Record<string, string>;
  socket?: { remoteAddress?: string } | null;
}) {
  const headers = opts.headers ?? {};
  return {
    headers: { get: (n: string) => headers[n.toLowerCase()] ?? null },
    socket: opts.socket === undefined ? { remoteAddress: '203.0.113.9' } : opts.socket,
  } as never;
}

describe('getClientIp', () => {
  const originalTrust = process.env.TRUST_PROXY;
  const originalVercel = process.env.VERCEL;

  afterEach(() => {
    if (originalTrust === undefined) delete process.env.TRUST_PROXY;
    else process.env.TRUST_PROXY = originalTrust;
    if (originalVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = originalVercel;
  });

  it('ignores a forged x-forwarded-for when not behind a proxy', () => {
    // The original bug: the limiter keyed on a header the caller fully
    // controls, so rotating the value reset the counter every request.
    process.env.TRUST_PROXY = 'false';
    delete process.env.VERCEL;
    const ip = getClientIp(
      req({ headers: { 'x-forwarded-for': '9.9.9.9' }, socket: { remoteAddress: '203.0.113.9' } })
    );
    expect(ip).toBe('203.0.113.9');
  });

  it('normalizes IPv4-mapped IPv6 socket addresses', () => {
    process.env.TRUST_PROXY = 'false';
    delete process.env.VERCEL;
    const ip = getClientIp(req({ socket: { remoteAddress: '::ffff:1.2.3.4' } }));
    expect(ip).toBe('1.2.3.4');
  });

  it('honours the left-most forwarded entry when behind a trusted proxy', () => {
    process.env.TRUST_PROXY = 'true';
    const ip = getClientIp(
      req({ headers: { 'x-forwarded-for': '198.51.100.7, 10.0.0.1' }, socket: { remoteAddress: '10.0.0.1' } })
    );
    expect(ip).toBe('198.51.100.7');
  });

  it('falls back to x-real-ip when x-forwarded-for is absent', () => {
    process.env.TRUST_PROXY = 'true';
    const ip = getClientIp(
      req({ headers: { 'x-real-ip': '198.51.100.8' }, socket: { remoteAddress: '10.0.0.1' } })
    );
    expect(ip).toBe('198.51.100.8');
  });

  it('returns unknown when there is no socket address at all', () => {
    process.env.TRUST_PROXY = 'false';
    delete process.env.VERCEL;
    const ip = getClientIp(req({ socket: null }));
    expect(ip).toBe('unknown');
  });
});

describe('checkRateLimit', () => {
  beforeEach(() => {
    resetRateLimits();
    process.env.TRUST_PROXY = 'false';
  });

  it('allows requests up to the limit then blocks', () => {
    for (let i = 0; i < 3; i++) {
      expect(checkRateLimit('user-a', 3).allowed).toBe(true);
    }
    const blocked = checkRateLimit('user-a', 3);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
  });

  it('tracks identities independently', () => {
    checkRateLimit('user-a', 1);
    expect(checkRateLimit('user-a', 1).allowed).toBe(false);
    expect(checkRateLimit('user-b', 1).allowed).toBe(true);
  });

  it('decrements remaining as requests accumulate', () => {
    expect(checkRateLimit('user-c', 3).remaining).toBe(2);
    expect(checkRateLimit('user-c', 3).remaining).toBe(1);
    expect(checkRateLimit('user-c', 3).remaining).toBe(0);
  });

  it('starts a fresh window once the old one expires', async () => {
    vi.useFakeTimers();
    try {
      checkRateLimit('user-d', 1);
      expect(checkRateLimit('user-d', 1).allowed).toBe(false);
      vi.advanceTimersByTime(61_000);
      expect(checkRateLimit('user-d', 1).allowed).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the map bounded under a flood of forged identities', () => {
    for (let i = 0; i < 10_500; i++) checkRateLimit(`forged-${i}`, 30);
    expect(rateLimitSize()).toBeLessThanOrEqual(10_000);
  });
});
