#!/usr/bin/env node

import { existsSync, readdirSync } from 'fs';
import { createRequire } from 'module';
import { spawn, execFileSync } from 'child_process';
import net from 'net';
import path from 'path';
import process from 'process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

function resolvePlaywright() {
  const req = createRequire(import.meta.url);

  for (const pkg of ['playwright-core', 'playwright']) {
    try {
      return req(pkg);
    } catch {
      // Try next location
    }
  }

  const npxRoot = path.join(process.env.HOME || '', '.npm', '_npx');
  if (existsSync(npxRoot)) {
    for (const entry of readdirSync(npxRoot)) {
      for (const pkg of ['playwright-core', 'playwright']) {
        const candidate = path.join(npxRoot, entry, 'node_modules', pkg, 'index.js');
        if (existsSync(candidate)) {
          return req(candidate);
        }
      }
    }
  }

  return null;
}

if (!resolvePlaywright() && process.env.AETHER_SMOKE_REEXEC !== '1') {
  try {
    execFileSync(
      'npx',
      ['--yes', '--package=playwright-core', 'node', __filename, ...process.argv.slice(2)],
      {
        cwd: repoRoot,
        stdio: 'inherit',
        env: { ...process.env, AETHER_SMOKE_REEXEC: '1' },
      }
    );
    process.exit(0);
  } catch (err) {
    process.exit(typeof err?.status === 'number' ? err.status : 1);
  }
}

const pw = resolvePlaywright();
if (!pw) {
  console.error('[smoke] Could not resolve playwright-core or playwright.');
  process.exit(1);
}

function findChromeExecutable() {
  const candidates = [
    process.env.CHROME_BIN,
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean);

  for (const bin of candidates) {
    if (existsSync(bin)) return bin;
  }

  try {
    const bundled = pw.chromium.executablePath();
    if (bundled && existsSync(bundled)) return bundled;
  } catch {
    // Ignored
  }
  return undefined;
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

async function waitForServer(url, timeoutMs = 25_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url, { redirect: 'manual' });
      if (res.status < 500) return;
    } catch {
      // Wait for boot
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for Next.js server at ${url}`);
}

async function startNextServer(port) {
  if (!existsSync(path.join(repoRoot, '.next', 'BUILD_ID'))) {
    throw new Error('Missing .next/BUILD_ID. Run "npm run build" before "npm run test:smoke".');
  }

  const nextBin = path.join(repoRoot, 'node_modules', '.bin', 'next');
  const cmd = existsSync(nextBin) ? nextBin : 'npx';
  const args = existsSync(nextBin)
    ? ['start', '-H', '127.0.0.1', '-p', String(port)]
    : ['next', 'start', '-H', '127.0.0.1', '-p', String(port)];

  const env = { ...process.env, NODE_ENV: 'production' };
  if (!env.DATABASE_URL && !existsSync(path.join(repoRoot, '.env'))) {
    env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/aether_smoke';
  }

  const logs = [];
  const child = spawn(cmd, args, {
    cwd: repoRoot,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  child.stdout?.on('data', (chunk) => logs.push(chunk.toString()));
  child.stderr?.on('data', (chunk) => logs.push(chunk.toString()));

  const exitPromise = new Promise((_, reject) => {
    child.once('exit', (code) => {
      reject(new Error(`next start exited prematurely (${code}). Logs:\n${logs.join('')}`));
    });
  });

  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    await Promise.race([waitForServer(baseUrl), exitPromise]);
  } catch (err) {
    child.kill('SIGTERM');
    throw err;
  }

  return { child, baseUrl };
}

const ROUTES = ['/', '/models', '/pricing', '/docs', '/code', '/showcase', '/status', '/login', '/changelog'];

async function auditRoute(page, baseUrl, route, options) {
  const pageErrors = [];
  const consoleErrors = [];

  const onPageError = (err) => pageErrors.push(err.message);
  const onConsole = (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  };

  page.on('pageerror', onPageError);
  page.on('console', onConsole);

  try {
    const res = await page.goto(`${baseUrl}${route}`, {
      waitUntil: 'networkidle',
      timeout: 25_000,
    });
    if (!res) throw new Error(`No response received for ${route}`);
    if (res.status() !== 200) {
      throw new Error(`Expected HTTP 200 for ${route}, received ${res.status()}`);
    }

    await page.waitForTimeout(200);

    const metrics = await page.evaluate(() => {
      const textLen = (document.body.innerText || '').trim().length;
      const doc = document.documentElement;
      const overflowPx = Math.max(0, doc.scrollWidth - window.innerWidth);
      const brokenImages = Array.from(document.querySelectorAll('img'))
        .filter((img) => {
          const style = window.getComputedStyle(img);
          if (style.display === 'none' || style.visibility === 'hidden') return false;
          return !img.complete || img.naturalWidth === 0;
        })
        .map((img) => img.getAttribute('src') || 'img');

      return { textLen, overflowPx, brokenImages };
    });

    if (metrics.textLen < 40) {
      throw new Error(`Route ${route} (${options.label}) rendered insufficient body text (${metrics.textLen} chars)`);
    }
    if (metrics.overflowPx > 1) {
      throw new Error(`Route ${route} (${options.label}) has horizontal overflow of ${metrics.overflowPx}px`);
    }
    if (metrics.brokenImages.length > 0) {
      throw new Error(`Route ${route} (${options.label}) has broken images: ${metrics.brokenImages.join(', ')}`);
    }
    if (pageErrors.length > 0) {
      throw new Error(`Route ${route} (${options.label}) pageerror: ${pageErrors.join(' | ')}`);
    }
    if (consoleErrors.length > 0) {
      throw new Error(`Route ${route} (${options.label}) console.error: ${consoleErrors.join(' | ')}`);
    }
  } finally {
    page.off('pageerror', onPageError);
    page.off('console', onConsole);
  }
}

async function verifyInteractiveFlows(context, baseUrl) {
  const page = await context.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });

  // 1. Theme toggle & persistence across reload on /
  await page.goto(`${baseUrl}/`, { waitUntil: 'networkidle' });
  const toggleBtn = page.locator('header button[aria-label*="Switch to"]').first();
  await toggleBtn.waitFor({ state: 'visible', timeout: 10_000 });

  const initialDark = await page.evaluate(() => document.documentElement.classList.contains('dark'));
  await toggleBtn.click();
  await page.waitForTimeout(100);
  const toggledDark = await page.evaluate(() => document.documentElement.classList.contains('dark'));
  if (toggledDark === initialDark) {
    throw new Error('Theme toggle button did not switch dark/light mode.');
  }

  await page.reload({ waitUntil: 'networkidle' });
  const persistedDark = await page.evaluate(() => document.documentElement.classList.contains('dark'));
  if (persistedDark !== toggledDark) {
    throw new Error('Theme preference did not persist across page reload.');
  }

  // 2. Interactive /docs Live API explorer tabs, live catalog selector, and zero storage leak
  await page.goto(`${baseUrl}/docs`, { waitUntil: 'networkidle' });
  await page.locator('#try-it-heading').scrollIntoViewIfNeeded();
  await page.getByRole('tab', { name: /Chat completions/i }).click();

  await page.route('**/api/v1/models', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        object: 'list',
        data: [
          {
            id: 'aether-smoke-live-model',
            object: 'model',
            aether: {
              name: 'Smoke Live Model',
              vendor: 'TestVendor',
              kind: 'chat',
              free: true,
              context_window: 128000,
            },
          },
        ],
      }),
    });
  });

  await page.getByRole('button', { name: /Sync live/i }).click();
  await page.waitForFunction(() => {
    const sel = document.getElementById('docs-live-model-select');
    return sel && sel.value === 'aether-smoke-live-model';
  });

  await page.getByRole('tab', { name: 'cURL', exact: true }).click();
  const curlText = await page.locator('#try-it pre code').innerText();
  if (!curlText.includes('/api/v1/chat/completions') || !curlText.includes('aether-smoke-live-model')) {
    throw new Error('Docs interactive explorer did not synchronize live model and cURL command.');
  }
  await page.unroute('**/api/v1/models');

  await page.fill('#docs-runner-key', 'aether_live_smoke_test_do_not_persist');
  const storageContainsSecret = await page.evaluate(() => {
    const dump = JSON.stringify({ ...localStorage, ...sessionStorage });
    return dump.includes('aether_live_smoke_test_do_not_persist');
  });
  if (storageContainsSecret) {
    throw new Error('Docs interactive explorer persisted API key into browser storage.');
  }

  // 3. Showcase SAMEORIGIN iframe + deterministic HyperFrames timeline contract
  await page.goto(`${baseUrl}/showcase`, { waitUntil: 'networkidle' });
  const iframeEl = page.locator('iframe[src="/video/hyperframes/index.html"]');
  await iframeEl.waitFor({ state: 'visible', timeout: 10_000 });
  const handle = await iframeEl.elementHandle();
  const frame = await handle?.contentFrame();
  if (!frame) {
    throw new Error('/showcase HyperFrames iframe did not load or was blocked by frame headers.');
  }
  await frame.waitForSelector('#root', { timeout: 10_000 });
  await frame.waitForFunction(() => Boolean(window.__timelines && window.__timelines.root), null, {
    timeout: 10_000,
  });
  const sceneText = await frame.evaluate(() => {
    const tl = window.__timelines && window.__timelines.root;
    if (!tl || tl.duration() !== 24) return null;
    tl.seek(12.5);
    const scene3 = document.getElementById('scene-3');
    return scene3 ? scene3.innerText : null;
  });
  if (!sceneText || !sceneText.includes('Secondary failover route')) {
    throw new Error('HyperFrames timeline contract failed inside /showcase iframe.');
  }

  // 4. Interactive /code Coding Workspace: sandboxed preview, file creation, and template switcher
  await page.goto(`${baseUrl}/code`, { waitUntil: 'networkidle' });
  const previewIframe = page.locator('iframe[title="Workspace live preview"]');
  await previewIframe.waitFor({ state: 'visible', timeout: 10_000 });
  const sandboxAttr = await previewIframe.getAttribute('sandbox');
  if (sandboxAttr !== 'allow-scripts') {
    throw new Error(`Expected isolated sandbox="allow-scripts" on /code preview, got "${sandboxAttr}"`);
  }

  await page.getByRole('button', { name: 'New file' }).click();
  await page.fill('input[placeholder*="helper"]', 'scratch.js');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.waitForSelector('textarea[aria-label="Code editor for scratch.js"]', { timeout: 5_000 });

  await page.selectOption('#workspace-template-select', 'js-sandbox');
  await page.waitForSelector('textarea[aria-label="Code editor for main.js"]', { timeout: 5_000 });

  if (errors.length > 0) {
    throw new Error(`Interactive smoke check reported runtime errors: ${errors.join(' | ')}`);
  }

  await page.close();
}

async function main() {
  let server = null;
  let browser = null;

  try {
    let baseUrl = process.env.SMOKE_BASE_URL;
    if (!baseUrl) {
      const port = await getFreePort();
      server = await startNextServer(port);
      baseUrl = server.baseUrl;
      console.log(`[smoke] Started Next.js production server at ${baseUrl}`);
    } else {
      console.log(`[smoke] Using external server at ${baseUrl}`);
    }

    const executablePath = findChromeExecutable();
    console.log(`[smoke] Launching Chromium (${executablePath || 'playwright-default'})`);

    browser = await pw.chromium.launch({
      headless: true,
      executablePath,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });

    const contexts = [
      {
        label: 'desktop-dark',
        expectDark: true,
        viewport: { width: 1280, height: 800 },
        themeInit: "if (window.self === window.top) { try { localStorage.setItem('aether_theme', 'dark'); } catch {} }",
      },
      {
        label: 'desktop-light',
        expectDark: false,
        viewport: { width: 1280, height: 800 },
        themeInit: "if (window.self === window.top) { try { localStorage.setItem('aether_theme', 'light'); } catch {} }",
      },
      {
        label: 'mobile-dark',
        expectDark: true,
        viewport: { width: 390, height: 844 },
        themeInit: "if (window.self === window.top) { try { localStorage.setItem('aether_theme', 'dark'); } catch {} }",
      },
    ];

    for (const cfg of contexts) {
      const ctx = await browser.newContext({ viewport: cfg.viewport });
      await ctx.addInitScript(cfg.themeInit);
      const page = await ctx.newPage();

      for (const route of ROUTES) {
        await auditRoute(page, baseUrl, route, { label: cfg.label });
        if (route === '/') {
          const hasDark = await page.evaluate(() => document.documentElement.classList.contains('dark'));
          if (hasDark !== cfg.expectDark) {
            throw new Error(`Expected dark=${cfg.expectDark} on ${cfg.label}, got ${hasDark}`);
          }
        }
      }
      console.log(`[smoke] Passed ${ROUTES.length} routes (${cfg.label})`);
      await ctx.close();
    }

    const interactiveCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await verifyInteractiveFlows(interactiveCtx, baseUrl);
    await interactiveCtx.close();
    console.log('[smoke] Passed interactive theme, /docs explorer, /showcase iframe, and /code workspace checks');
  } finally {
    await browser?.close().catch(() => {});
    if (server?.child) {
      server.child.kill('SIGTERM');
    }
  }
}

main().catch((err) => {
  console.error('[smoke] FAILED:', err instanceof Error ? err.message : err);
  process.exit(1);
});
