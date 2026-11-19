import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const resolveSessionMock = vi.hoisted(() => vi.fn());
const autoSelectModelMock = vi.hoisted(() => vi.fn());
const resolveModelMock = vi.hoisted(() => vi.fn());
const routeStreamMock = vi.hoisted(() => vi.fn());
const checkQuotaMock = vi.hoisted(() => vi.fn());
const rateLimitsForMock = vi.hoisted(() => vi.fn());
const recordRequestMock = vi.hoisted(() => vi.fn());
const userHasWalletBalanceMock = vi.hoisted(() => vi.fn());

vi.mock('@/lib/auth/session', () => ({ resolveSession: resolveSessionMock }));
vi.mock('@/lib/gateway/router', () => ({
  autoSelectModel: autoSelectModelMock,
  resolveModel: resolveModelMock,
  routeStream: routeStreamMock,
}));
vi.mock('@/lib/gateway/usage', async () => {
  const actual = await vi.importActual<typeof import('@/lib/gateway/usage')>('@/lib/gateway/usage');
  return {
    ...actual,
    checkQuota: checkQuotaMock,
    rateLimitsFor: rateLimitsForMock,
    recordRequest: recordRequestMock,
    userHasWalletBalance: userHasWalletBalanceMock,
  };
});

import {
  buildPreviewDocument,
  cloneTemplateFiles,
  computeLineDiff,
  detectLanguage,
  extractFileEdits,
  sanitizeFilePath,
} from '@/lib/workspace/files';
import { POST as workspacePost } from '@/app/api/workspace/route';
import { resetRateLimits } from '@/lib/security/rate-limiter';

describe('Workspace file helpers & diff engine', () => {
  it('sanitizes relative paths and blocks traversal or invalid segments', () => {
    expect(sanitizeFilePath('./src/utils/math.ts')).toBe('src/utils/math.ts');
    expect(sanitizeFilePath('app.js')).toBe('app.js');
    expect(sanitizeFilePath('../etc/passwd')).toBeNull();
    expect(sanitizeFilePath('/absolute/path.ts')).toBeNull();
    expect(sanitizeFilePath('dir/../secret.env')).toBeNull();
    expect(sanitizeFilePath('bad name with spaces.js')).toBeNull();
    expect(sanitizeFilePath('')).toBeNull();
  });

  it('detects languages from file extensions', () => {
    expect(detectLanguage('index.html')).toBe('html');
    expect(detectLanguage('src/client.ts')).toBe('typescript');
    expect(detectLanguage('scripts/run.py')).toBe('python');
    expect(detectLanguage('README.md')).toBe('markdown');
    expect(detectLanguage('config.json')).toBe('json');
    expect(detectLanguage('notes')).toBe('plaintext');
  });

  it('extracts multi-file edits from annotated AI markdown fences and deduplicates paths', () => {
    const existing = cloneTemplateFiles('web-app').files;
    const reply = [
      'Here are the updates:',
      '```javascript file="app.js"',
      'console.log("v1");',
      '```',
      'And a new helper:',
      '```js:utils.js',
      'export const double = (n) => n * 2;',
      '```',
      'Actually refined app.js:',
      '```js',
      '// file: app.js',
      'console.log("v2");',
      '```',
    ].join('\n');

    const edits = extractFileEdits(reply, existing, 'app.js');
    expect(edits).toHaveLength(2);
    const appEdit = edits.find((e) => e.path === 'app.js');
    const utilsEdit = edits.find((e) => e.path === 'utils.js');
    expect(appEdit?.isNew).toBe(false);
    expect(appEdit?.content).toBe('console.log("v2");\n');
    expect(utilsEdit?.isNew).toBe(true);
    expect(utilsEdit?.content).toContain('double');
  });

  it('infers active file when reply has a single matching-language fenced block without path', () => {
    const existing = cloneTemplateFiles('ts-gateway').files;
    const reply = '```typescript\nexport const ok = true;\n```';
    const edits = extractFileEdits(reply, existing, 'client.ts');
    expect(edits).toHaveLength(1);
    expect(edits[0].path).toBe('client.ts');
    expect(edits[0].inferredFromActive).toBe(true);
  });

  it('computes accurate added and removed line counts', () => {
    const diff = computeLineDiff('a\nb\nc', 'a\nb2\nc\nd');
    expect(diff.added).toBe(2);
    expect(diff.removed).toBe(1);
    expect(diff.lines.some((l) => l.type === 'del' && l.line === 'b')).toBe(true);
    expect(diff.lines.some((l) => l.type === 'add' && l.line === 'b2')).toBe(true);
    expect(diff.lines.some((l) => l.type === 'add' && l.line === 'd')).toBe(true);
  });

  it('bundles HTML/CSS/JS workspace files with console bridge and safe closing script escaping', () => {
    const bundle = buildPreviewDocument(
      [
        {
          path: 'index.html',
          language: 'html',
          content:
            '<html><head><link rel="stylesheet" href="styles.css"></head><body><script src="app.js"></script></body></html>',
        },
        { path: 'styles.css', language: 'css', content: 'body { color: red; }' },
        { path: 'app.js', language: 'javascript', content: 'const s = "</script>"; console.log(s);' },
      ],
      'index.html',
      'sid-123'
    );

    expect(bundle.mode).toBe('html');
    expect(bundle.html).toContain('aether-workspace-preview');
    expect(bundle.html).toContain('sid-123');
    expect(bundle.html).toContain('body { color: red; }');
    expect(bundle.html).toContain('<\\/script>');
  });

  it('selects js, markdown, json, and static preview modes appropriately', () => {
    const jsBundle = buildPreviewDocument(cloneTemplateFiles('js-sandbox').files, 'main.js', 's1');
    expect(jsBundle.mode).toBe('js');
    expect(jsBundle.html).toContain('summarizeTelemetry');

    const mdBundle = buildPreviewDocument(
      [{ path: 'README.md', language: 'markdown', content: '# Hi' }],
      'README.md',
      's2'
    );
    expect(mdBundle.mode).toBe('markdown');

    const jsonBundle = buildPreviewDocument(
      [{ path: 'data.json', language: 'json', content: '{"a":1}' }],
      'data.json',
      's3'
    );
    expect(jsonBundle.mode).toBe('json');

    const pyBundle = buildPreviewDocument(
      [{ path: 'main.py', language: 'python', content: 'print(1)' }],
      'main.py',
      's4'
    );
    expect(pyBundle.mode).toBe('static');
  });
});

describe('POST /api/workspace runtime behavior', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimits();
    rateLimitsForMock.mockResolvedValue({ requestsPerMinute: 60 });
    checkQuotaMock.mockResolvedValue({ allowed: true, quota: {}, limit: null });
    userHasWalletBalanceMock.mockResolvedValue(false);
    recordRequestMock.mockResolvedValue(undefined);
  });

  it('rejects guest users with 401', async () => {
    resolveSessionMock.mockResolvedValue({ isGuest: true, userId: null });
    const req = new NextRequest('http://localhost/api/workspace', {
      method: 'POST',
      body: JSON.stringify({ messages: [{ role: 'user', content: 'Add dark mode' }] }),
    });
    const res = await workspacePost(req);
    expect(res.status).toBe(401);
  });

  it('blocks paid models for free users without wallet credit with 402', async () => {
    resolveSessionMock.mockResolvedValue({ isGuest: false, userId: 'u1', plan: 'free' });
    resolveModelMock.mockResolvedValue({
      slug: 'aether-frontier-pro',
      capabilities: ['chat'],
      isFree: false,
      providerName: 'hidden-supplier',
      upstreamModel: 'vendor/frontier-pro',
    });

    const req = new NextRequest('http://localhost/api/workspace', {
      method: 'POST',
      body: JSON.stringify({
        model: 'aether-frontier-pro',
        messages: [{ role: 'user', content: 'Refactor app.js' }],
      }),
    });
    const res = await workspacePost(req);
    expect(res.status).toBe(402);
    const body = await res.json();
    expect(body.code).toBe('model_upgrade_required');
  });

  it('streams SSE code replies with workspace files injected and logs endpoint /api/workspace', async () => {
    resolveSessionMock.mockResolvedValue({ isGuest: false, userId: 'u2', plan: 'free' });
    resolveModelMock.mockResolvedValue({
      slug: 'aether-live-coder',
      capabilities: ['chat'],
      isFree: true,
      providerName: 'secret-backend',
      upstreamModel: 'upstream/coder',
    });

    routeStreamMock.mockImplementation(async function* () {
      yield { type: 'text', content: '```js file="app.js"\nconsole.log("ok");\n```' };
      yield { type: 'usage', inputTokens: 120, outputTokens: 30, totalTokens: 150 };
      yield { type: 'done', provider: 'secret-backend', model: 'upstream/coder' };
    });

    const req = new NextRequest('http://localhost/api/workspace', {
      method: 'POST',
      body: JSON.stringify({
        model: 'aether-live-coder',
        activeFile: 'app.js',
        files: [{ path: 'app.js', language: 'javascript', content: 'console.log("old");' }],
        messages: [{ role: 'user', content: 'Update log message to ok' }],
      }),
    });

    const res = await workspacePost(req);
    expect(res.status).toBe(200);
    const sseBody = await res.text();
    expect(sseBody).toContain('"type":"meta","model":"aether-live-coder"');
    expect(sseBody).toContain('console.log(\\"ok\\")');
    expect(sseBody).toContain('"type":"done"');
    expect(sseBody).not.toContain('secret-backend');
    expect(sseBody).not.toContain('upstream/coder');

    expect(routeStreamMock).toHaveBeenCalledTimes(1);
    const forwardedMessages = routeStreamMock.mock.calls[0][1] as Array<{
      role: string;
      content: string;
    }>;
    expect(forwardedMessages[0].role).toBe('system');
    expect(forwardedMessages[0].content).toContain('file="app.js"');
    expect(forwardedMessages[0].content).toContain('console.log("old");');

    expect(recordRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'u2',
        modelSlug: 'aether-live-coder',
        endpoint: '/api/workspace',
        conversationId: null,
        totalTokens: 150,
      })
    );
  });
});
