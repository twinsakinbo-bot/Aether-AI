import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';

const repoRoot = path.resolve(__dirname, '..');
const read = (...p: string[]) => readFileSync(path.join(repoRoot, ...p), 'utf8');

/**
 * The playground as a place to work.
 *
 * A playground that forgets the last thing you tried is a prompt box. The
 * conversation is what makes it worth coming back to, and the tokens are what
 * make it cost what it costs.
 */

describe('the playground keeps the conversation', () => {
  const route = read('src', 'app', 'api', 'playground', 'route.ts');
  const client = read('src', 'components', 'gateway', 'PlaygroundClient.tsx');

  it('writes the message the user sent', () => {
    expect(route).toMatch(/addMessage/);
    expect(route).toMatch(/role: 'user'/);
  });

  it('writes the answer the model gave, with what it cost', () => {
    expect(route).toMatch(/role: 'assistant'/);
    expect(route).toMatch(/totalTokens: countedTotal/);
    expect(route).toMatch(/latencyMs/);
  });

  it('counts the tokens even when the provider sends no usage block', () => {
    // A provider that reports nothing would otherwise record zero, and the
    // caller's usage would read as nothing when they spent something.
    expect(route).toMatch(/countedInput/);
    expect(route).toMatch(/reported = inputTokens \+ outputTokens/);
  });

  it('starts a conversation when there is not one already', () => {
    expect(route).toMatch(/createConversation/);
    expect(route).toMatch(/conversationId/);
  });

  it('sends the conversation id back so the browser can keep the thread', () => {
    expect(route).toMatch(/type: 'meta'[^\n]*conversationId/);
  });

  it('meters the request against the plan', () => {
    expect(route).toMatch(/checkQuota/);
    expect(route).toMatch(/recordRequest/);
  });

  it('shows the conversation list and opens a conversation', () => {
    expect(client).toMatch(/PlaygroundSidebar/);
    expect(client).toMatch(/openConversation/);
    expect(client).toMatch(/\/api\/playground\/conversations/);
  });

  it('shows how many tokens the conversation has used', () => {
    expect(client).toMatch(/tokens in this chat/);
  });

  it('renders assistant messages as rich Markdown rather than plain pre-wrap', () => {
    expect(client).toMatch(/<Markdown\s+content=\{turn\.content\}/);
  });
});

describe('the conversation store', () => {
  const store = read('src', 'lib', 'gateway', 'playground.ts');

  it('scopes every read to the account that owns it', () => {
    expect(store).toMatch(/where: \{ id: conversationId, userId \}/);
    expect(store).toMatch(/where: \{ userId \}/);
  });

  it('names a conversation after what was said in it', () => {
    expect(store).toMatch(/New chat/);
    expect(store).toMatch(/conversation\.title === 'New chat'/);
  });
});

describe('the saved prompts', () => {
  const presets = read('src', 'app', 'api', 'playground', 'presets', 'route.ts');

  it('are the account\'s own', () => {
    expect(presets).toMatch(/resolveSession/);
    expect(presets).toMatch(/createPreset/);
  });

  it('need a name and a prompt', () => {
    expect(presets).toMatch(/A preset needs a name and a system prompt/);
  });
});

describe('the status page', () => {
  const page = read('src', 'app', 'status', 'page.tsx');

  it('reports the gateway rather than the backends', () => {
    expect(page).toMatch(/modelsPublished/);
    expect(page).toMatch(/successRate/);
    expect(page).toMatch(/p95LatencyMs/);
  });

  it('does not name a backend', () => {
    for (const backend of ['vercel', 'openrouter', 'groq', 'cerebras', 'xkiro']) {
      expect(page.toLowerCase()).not.toContain(backend);
    }
  });

  it('shows Offline instead of 100.00% when unhealthy and falls back cleanly on empty subsystems', () => {
    expect(page).toMatch(/const down = !status\.healthy/);
    expect(page).toMatch(/down \? 'Offline'/);
    expect(page).toMatch(/fallbackSubsystems/);
    expect(page).toMatch(/Unavailable/);
  });

  it('exposes /api/status for live SiteHeader and AppTopBar telemetry pills', () => {
    const apiStatus = read('src', 'app', 'api', 'status', 'route.ts');
    expect(apiStatus).toMatch(/readStatus\(1\)/);
    expect(apiStatus).toMatch(/'operational'/);
    expect(apiStatus).toMatch(/'degraded'/);
    expect(apiStatus).toMatch(/'down'/);

    expect(read('src', 'components', 'site', 'SiteHeader.tsx')).toMatch(/useLiveStatus/);
    expect(read('src', 'components', 'app', 'AppTopBar.tsx')).toMatch(/useLiveStatus/);
  });
});

describe('the dashboard usage chart and quickstart experience', () => {
  it('supports keyboard focus and arrow navigation across usage data points', () => {
    const chart = read('src', 'components', 'dashboard', 'DailyTokenChart.tsx');
    expect(chart).toMatch(/aria-live="polite"/);
    expect(chart).toMatch(/tabIndex=\{0\}/);
    expect(chart).toMatch(/role="button"/);
    expect(chart).toMatch(/ArrowRight/);
    expect(chart).toMatch(/ArrowLeft/);
    expect(chart).toMatch(/Home/);
    expect(chart).toMatch(/End/);
  });

  it('personalizes quickstart snippets with active key prefix and restores setup guide', () => {
    const overview = read('src', 'components', 'dashboard', 'DashboardOverview.tsx');
    expect(overview).toMatch(/primaryPrefix/);
    expect(overview).toMatch(/reopenOnboarding/);
    expect(overview).toMatch(/Setup guide/);
  });
});
