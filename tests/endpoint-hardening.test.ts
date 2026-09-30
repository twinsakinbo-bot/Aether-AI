import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';
import { checkRateLimit, resetRateLimits } from '@/lib/security/rate-limiter';

const repoRoot = path.resolve(__dirname, '..');
const read = (...p: string[]) => readFileSync(path.join(repoRoot, ...p), 'utf8');

/**
 * Endpoint hardening.
 *
 * `/api/chat` was the only rate-limited route in the app. TTS, transcription,
 * and checkout were all fully open while proxying paid providers, and
 * `/api/diagnostics` returned provider configuration plus raw upstream error
 * strings to any anonymous caller. These assertions lock the guards in place so
 * a new route cannot quietly ship without them.
 */

describe('/api/diagnostics is not public', () => {
  const source = read('src', 'app', 'api', 'diagnostics', 'route.ts');

  it('requires an authenticated session', () => {
    expect(source).toMatch(/if \(!session\.userId\)/);
    expect(source).toContain('status: 401');
  });

  it('rate limits itself', () => {
    expect(source).toContain('checkRateLimit');
  });

  it('never returns a raw error message to the client', () => {
    // Returning err.message from a route that touches the DB can leak connection
    // strings and provider detail.
    expect(source).not.toMatch(/error:\s*err\.message/);
    expect(source).not.toMatch(/error:\s*error\.message/);
  });

  it('truncates upstream provider error text even for admins', () => {
    expect(source).toContain('summarizeError');
  });
});

describe('paid endpoints are guarded', () => {
  it('rate limits text-to-speech', () => {
    const source = read('src', 'app', 'api', 'tts', 'route.ts');
    expect(source).toContain('guardExpensiveRequest');
    expect(source).toContain('upstreamError');
  });

  it('rate limits transcription and caps the upload', () => {
    const source = read('src', 'app', 'api', 'transcribe', 'route.ts');
    expect(source).toContain('guardExpensiveRequest');
    expect(source).toMatch(/MAX_AUDIO_BYTES/);
  });

  it('requires auth for checkout so a plan can never attach to a guest', () => {
    const source = read('src', 'app', 'api', 'billing', 'checkout', 'route.ts');
    expect(source).toContain('requireAuth: true');
  });

  it('does not leak raw upstream errors from paid endpoints', () => {
    for (const route of ['tts', 'transcribe', 'billing/checkout']) {
      const source = read('src', 'app', 'api', route.split('/').join(path.sep), 'route.ts');
      expect(source).not.toMatch(/error:\s*`\$\{?res\.status/);
      expect(source).not.toMatch(/error:\s*err\.message/);
    }
  });
});

describe('request guard policy', () => {
  beforeEach(() => {
    resetRateLimits();
  });

  it('keys limits per-label so one route cannot exhaust another', () => {
    expect(checkRateLimit('tts:1.2.3.4', 5).allowed).toBe(true);
    expect(checkRateLimit('transcribe:1.2.3.4', 5).allowed).toBe(true);
  });

  it('enforces the cap for a given label', () => {
    for (let i = 0; i < 3; i++) checkRateLimit('tts:9.9.9.9', 3);
    expect(checkRateLimit('tts:9.9.9.9', 3).allowed).toBe(false);
  });
});

describe('security headers', () => {
  const config = read('next.config.ts');

  it('sets a content security policy', () => {
    expect(config).toContain('Content-Security-Policy');
    expect(config).toMatch(/default-src 'self'/);
  });

  it('forbids framing and object embedding', () => {
    expect(config).toMatch(/frame-ancestors 'none'/);
    expect(config).toMatch(/object-src 'none'/);
  });

  it('sets nosniff, referrer policy, and HSTS', () => {
    expect(config).toContain('nosniff');
    expect(config).toContain('Referrer-Policy');
    expect(config).toContain('Strict-Transport-Security');
  });

  it('allows the microphone for voice mode', () => {
    expect(config).toContain('microphone=(self)');
  });

  it('hides the framework version', () => {
    expect(config).toContain('poweredByHeader: false');
  });
});

describe('error boundaries exist', () => {
  it('has a global and a route-level boundary', () => {
    expect(() => read('src', 'app', 'global-error.tsx')).not.toThrow();
    expect(() => read('src', 'app', 'error.tsx')).not.toThrow();
    expect(() => read('src', 'app', 'not-found.tsx')).not.toThrow();
  });
});
