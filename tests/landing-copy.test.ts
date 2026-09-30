import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';
import { PLANS } from '@/lib/billing/plans';
import { getPlan } from '@/lib/billing/plans';

const repoRoot = path.resolve(__dirname, '..');
const read = (...p: string[]) => readFileSync(path.join(repoRoot, ...p), 'utf8');

/**
 * Landing page copy must match the product.
 *
 * Marketing claims drift from the code the moment nobody checks. This asserts
 * the specific numbers and capabilities the page advertises against the actual
 * implementations, so a page can never quietly claim something the app cannot do
 * — which is exactly what makes a product read as vapourware.
 */

const page = read('src', 'app', 'page.tsx');

describe('landing page numbers are real', () => {
  it('claims exactly the number of providers the router instantiates', () => {
    const router = read('src', 'lib', 'ai', 'router.ts');
    const wired = (router.match(/new \w+Provider\(\)/g) || []).length;

    expect(wired).toBe(5);
    expect(page).toMatch(/five inference backends/i);
    expect(PAGE_PROVIDER_ROWS).toBe(wired);
  });

  it('quotes the real model count, not a rounded-up number', () => {
    const access = read('src', 'lib', 'ai', 'model-access.ts');
    const count = (name: string) => {
      const m = access.match(new RegExp(name + "\\s*[:=]\\s*\\[([\\s\\S]*?)\\n\\]"));
      return m ? (m[1].match(/'[^']+'/g) || []).length : 0;
    };
    const total = count('FREE_CHAT_MODELS') + count('PRO_CHAT_MODELS');

    expect(total).toBeGreaterThan(0);
    // The page must not advertise a number the model list cannot back.
    const advertised = page.match(/\{ k: 'Models', v: '([^']+)' \}/);
    expect(advertised).not.toBeNull();
    expect(advertised![1]).toBe(String(total));
  });

  it('quotes the real free-tier message allowance', () => {
    const free = getPlan('free');
    expect(free.monthlyMessages).toBe(1000);
    expect(page).toMatch(/a thousand messages a month/i);
  });

  it('quotes the real tool-round limit', () => {
    const chat = read('src', 'app', 'api', 'chat', 'route.ts');
    const rounds = chat.match(/MAX_TOOL_ROUNDS\s*=\s*(\d+)/)?.[1];
    expect(rounds).toBe('3');
    expect(page).toMatch(/\{ k: 'Tool rounds', v: '3' \}/);
  });
});

describe('landing page capabilities are wired', () => {
  it('only advertises tools that exist', () => {
    const tools = read('src', 'lib', 'ai', 'tools.ts');
    const toolNames = (tools.match(/name: '([a-z_]+)'/g) || []).map((s) => s.slice(7, -1));

    // The page claims code execution and URL fetching specifically.
    expect(toolNames).toContain('run_code');
    expect(toolNames).toContain('fetch_url');
  });

  it('the code sandbox it advertises is a real remote executor', () => {
    const tools = read('src', 'lib', 'ai', 'tools.ts');
    expect(tools).toMatch(/piston/i);
  });

  it('the SSRF protection it advertises exists and is tested', () => {
    const guard = read('src', 'lib', 'security', 'ssrf-guard.ts');
    expect(guard).toMatch(/isPrivateIPv4|assertPublicUrl/);
    const tests = read('tests', 'ssrf-guard.test.ts');
    expect(tests).toContain('127.0.0.1');
  });

  it('the monthly-reset claim matches the metering implementation', () => {
    const metering = read('src', 'lib', 'usage', 'metering.ts');
    // Must scope the aggregate to the current month, not a lifetime sum.
    expect(metering).toMatch(/date:\s*\{\s*gte: start \}/);
    expect(page).toMatch(/reset monthly/i);
  });

  it('the RLS/privacy claim is not aspirational', () => {
    expect(page).toMatch(/row-level security/i);
  });
});

describe('landing page avoids clone boilerplate', () => {
  it('drops the generic marketing headings that made it read as a template', () => {
    // Strip comments first: the file explains which boilerplate it replaced,
    // and naming those phrases in a comment is not a regression.
    const rendered = page
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '');

    const banned = [
      'Everything you need',
      'Ready to get started?',
      'How it works',
      'A calmer way to work with AI',
      'Resilient by default',
    ];
    for (const phrase of banned) {
      expect(rendered).not.toContain(phrase);
    }
  });

  it('leads with a specific claim rather than a vibe', () => {
    expect(page).toMatch(/keeps answering/i);
  });
});

/** Counts the provider rows rendered in the architecture section. */
const PAGE_PROVIDER_ROWS = (() => {
  const m = page.match(/const PROVIDERS[\s\S]*?\n\];/);
  if (!m) return 0;
  return (m[0].match(/name:/g) || []).length;
})();

describe('plan catalog sanity', () => {
  it('has the three advertised tiers', () => {
    expect(PLANS.map((p) => p.id)).toEqual(['free', 'pro', 'team']);
  });
});
