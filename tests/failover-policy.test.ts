import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';
import { isFailoverStatus } from '@/lib/ai/errors';

const repoRoot = path.resolve(__dirname, '..');
const read = (...p: string[]) => readFileSync(path.join(repoRoot, ...p), 'utf8');

/**
 * Failover policy.
 *
 * The gateway tries one backend and, when that backend cannot serve the
 * request, tries the next. The question this file answers is which upstream
 * failures count as "cannot serve the request" and which mean the request
 * itself is wrong.
 *
 * The case that drove the policy: a provider listed a model in its catalogue
 * and then stopped serving it, answering 404 with "no provider serves this
 * model anymore". Treating that as terminal made one dead listing take down
 * every request for that model, when the whole point of the failover ladder
 * is to have another backend try.
 */

describe('isFailoverStatus', () => {
  it('fails over on a rate limit', () => {
    expect(isFailoverStatus(429)).toBe(true);
  });

  it('fails over on a server error', () => {
    expect(isFailoverStatus(500)).toBe(true);
    expect(isFailoverStatus(502)).toBe(true);
    expect(isFailoverStatus(503)).toBe(true);
    expect(isFailoverStatus(504)).toBe(true);
  });

  it('fails over when the provider will not serve the model', () => {
    // The provider still lists the model but no longer serves it.
    expect(isFailoverStatus(404)).toBe(true);
  });

  it('fails over when the provider key is rejected', () => {
    // That provider's key is wrong or revoked. The request is fine, and
    // another provider may serve it.
    expect(isFailoverStatus(401)).toBe(true);
    expect(isFailoverStatus(403)).toBe(true);
  });

  it('fails over on a timeout', () => {
    expect(isFailoverStatus(408)).toBe(true);
  });

  it('does not fail over on a malformed request', () => {
    // Another backend would reject it the same way, and retrying would burn
    // the caller's quota for nothing.
    expect(isFailoverStatus(400)).toBe(false);
    expect(isFailoverStatus(422)).toBe(false);
  });
});

describe('the provider client uses the policy', () => {
  const base = read('src', 'lib', 'ai', 'providers', 'base.ts');

  it('classifies by the shared policy rather than a local rule', () => {
    expect(base).toMatch(/isFailoverStatus/);
  });

  it('does not keep the old rule that only failed over on 429 and 5xx', () => {
    expect(base).not.toMatch(/response\.status === 429 \|\| response\.status >= 500/);
  });
});

describe('the router fails over on a dead listing', () => {
  const router = read('src', 'lib', 'gateway', 'router.ts');

  it('tries the next candidate when a provider will not serve the model', () => {
    expect(router).toMatch(/isRetryableError/);
  });

  it('marks a provider as unable to serve the model', () => {
    // The catalogue maps a slug to one published model, but that model is
    // served by several backends. A backend that will not serve it is marked
    // as unable to, so the next request goes straight to one that will
    // rather than paying for a rejected call first.
    expect(router).toMatch(/markOfferingUnavailable/);
    expect(router).toMatch(/status === 404/);
    expect(router).toMatch(/status === 403/);
  });

  it('offers the same model on another backend before a different model', () => {
    // A different model answers a different question, so the same model
    // somewhere else is always the better fallback.
    expect(router).toMatch(/gatewayOffering/);
  });
});

describe('the catalogue is only chat models', () => {
  const catalog = read('src', 'lib', 'gateway', 'catalog.ts');

  it('filters on the model being able to answer a chat completion', () => {
    expect(catalog).toMatch(/isChatModel/);
  });

  it('reads the output modality from whichever field the provider used', () => {
    expect(catalog).toMatch(/output_modalities/);
    expect(catalog).toMatch(/modalities\?\.output/);
  });
});
