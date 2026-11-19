/**
 * Pure utilities for the Aether Coding Workspace:
 * - Virtual project file types & starter templates
 * - Safe path sanitization & language detection
 * - AI fenced code-block extraction (`file="..."`, `title="..."`, `lang:path`, leading file comments)
 * - Compact LCS line diffing for review-before-apply
 * - Sandboxed HTML/JS preview bundling with postMessage console bridge
 */

export interface WorkspaceFile {
  path: string;
  language: string;
  content: string;
}

export interface WorkspaceTemplate {
  id: string;
  name: string;
  description: string;
  badge: string;
  entryFile: string;
  files: WorkspaceFile[];
}

export interface ParsedCodeArtifact {
  path: string;
  language: string;
  content: string;
  isNew: boolean;
  inferredFromActive: boolean;
}

export interface DiffLine {
  type: 'same' | 'add' | 'del';
  line: string;
  oldNum?: number;
  newNum?: number;
}

export interface LineDiffSummary {
  lines: DiffLine[];
  added: number;
  removed: number;
}

export type PreviewMode = 'html' | 'js' | 'markdown' | 'json' | 'static';

export interface PreviewBundle {
  mode: PreviewMode;
  html: string;
  entryPath: string;
}

const EXTENSION_LANGUAGE_MAP: Record<string, string> = {
  html: 'html',
  htm: 'html',
  svg: 'xml',
  xml: 'xml',
  css: 'css',
  scss: 'css',
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  jsx: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  json: 'json',
  py: 'python',
  md: 'markdown',
  markdown: 'markdown',
  sh: 'bash',
  bash: 'bash',
  zsh: 'bash',
  sql: 'sql',
  go: 'go',
  rs: 'rust',
  yaml: 'yaml',
  yml: 'yaml',
  txt: 'plaintext',
};

const LANGUAGE_ALIASES: Record<string, string> = {
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  py: 'python',
  htm: 'html',
  md: 'markdown',
  yml: 'yaml',
  sh: 'bash',
  shell: 'bash',
  rs: 'rust',
  golang: 'go',
};

export function normalizeLanguage(lang?: string | null): string {
  const clean = (lang || '').trim().toLowerCase();
  if (!clean) return 'plaintext';
  return LANGUAGE_ALIASES[clean] || clean;
}

export function detectLanguage(filePath: string): string {
  const clean = filePath.trim().toLowerCase();
  const base = clean.split('/').pop() || clean;
  if (base === 'dockerfile') return 'bash';
  const dot = base.lastIndexOf('.');
  if (dot <= 0 || dot === base.length - 1) return 'plaintext';
  const ext = base.slice(dot + 1);
  return EXTENSION_LANGUAGE_MAP[ext] || 'plaintext';
}

/**
 * Sanitizes a user- or model-supplied relative workspace file path.
 * Rejects path traversal, absolute roots, control characters, and empty segments.
 */
export function sanitizeFilePath(rawPath: string): string | null {
  if (typeof rawPath !== 'string') return null;
  let normalized = rawPath.trim().replace(/\\/g, '/');
  normalized = normalized.replace(/^\.\//, '');
  if (!normalized || normalized.startsWith('/') || normalized.includes('\0')) return null;
  if (normalized.length > 120) return null;

  const segments = normalized.split('/');
  if (segments.length > 6) return null;

  const safeSegments: string[] = [];
  for (const seg of segments) {
    const trimmed = seg.trim();
    if (!trimmed || trimmed === '.' || trimmed === '..') return null;
    if (!/^[a-zA-Z0-9._-]+$/.test(trimmed)) return null;
    safeSegments.push(trimmed);
  }

  return safeSegments.join('/');
}

/** Estimates rough token count across workspace files for context awareness. */
export function estimateWorkspaceTokens(files: WorkspaceFile[]): number {
  const totalChars = files.reduce((sum, f) => sum + f.path.length + f.content.length + 24, 0);
  return Math.max(1, Math.ceil(totalChars / 4));
}

export const WORKSPACE_TEMPLATES: WorkspaceTemplate[] = [
  {
    id: 'web-app',
    name: 'Interactive Web App',
    description: 'Live HTML, CSS, and JavaScript app with instant sandboxed preview and console.',
    badge: 'HTML / JS',
    entryFile: 'index.html',
    files: [
      {
        path: 'index.html',
        language: 'html',
        content: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Token & Latency Estimator</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <main class="shell">
    <header class="head">
      <span class="eyebrow">Aether Code Preview</span>
      <h1>Prompt Cost &amp; Token Estimator</h1>
      <p class="subtitle">Edit the files on the left or ask any live model on the right to extend this app.</p>
    </header>

    <section class="panel">
      <label for="prompt-input" class="field-label">Sample prompt</label>
      <textarea id="prompt-input" rows="4">Summarize the architecture of a multi-provider AI gateway with automatic failover and token metering.</textarea>

      <div class="controls">
        <label class="rate-box">
          <span>Input rate ($ / 1M tokens)</span>
          <input id="rate-input" type="number" min="0" step="0.05" value="0.50" />
        </label>
        <label class="rate-box">
          <span>Expected output tokens</span>
          <input id="output-tokens" type="number" min="16" step="64" value="256" />
        </label>
      </div>

      <div class="metrics" id="metrics">
        <div class="metric">
          <span class="metric-label">Est. input tokens</span>
          <strong class="metric-value" id="m-tokens">0</strong>
        </div>
        <div class="metric">
          <span class="metric-label">Characters</span>
          <strong class="metric-value" id="m-chars">0</strong>
        </div>
        <div class="metric">
          <span class="metric-label">Est. request cost</span>
          <strong class="metric-value" id="m-cost">$0.0000</strong>
        </div>
      </div>

      <button type="button" id="log-btn" class="action-btn">Log snapshot to console</button>
    </section>
  </main>
  <script src="app.js"></script>
</body>
</html>
`,
      },
      {
        path: 'styles.css',
        language: 'css',
        content: `:root {
  color-scheme: dark;
  --bg: #111113;
  --card: #19191b;
  --raised: #232325;
  --border: rgba(237, 237, 237, 0.1);
  --text: #ededed;
  --muted: #9a9aa0;
  --accent: #2b8bff;
}

* {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}

body {
  font-family: ui-sans-serif, system-ui, -apple-system, sans-serif;
  background: var(--bg);
  color: var(--text);
  min-height: 100vh;
  padding: 24px;
}

.shell {
  max-width: 640px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.eyebrow {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  color: var(--accent);
}

h1 {
  font-size: 24px;
  font-weight: 500;
  letter-spacing: -0.02em;
  margin-top: 6px;
}

.subtitle {
  font-size: 14px;
  color: var(--muted);
  margin-top: 6px;
  line-height: 1.5;
}

.panel {
  background: var(--card);
  border: 1px solid var(--border);
  border-radius: 14px;
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.field-label {
  font-size: 12px;
  color: var(--muted);
}

textarea,
input {
  width: 100%;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 10px;
  color: var(--text);
  font-size: 13px;
  padding: 10px 12px;
  font-family: inherit;
  outline: none;
}

textarea:focus,
input:focus {
  border-color: var(--accent);
}

.controls {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.rate-box {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 12px;
  color: var(--muted);
}

.metrics {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: 10px;
}

.metric {
  background: var(--raised);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 12px;
  min-width: 0;
}

.metric-label {
  display: block;
  font-size: 11px;
  color: var(--muted);
  margin-bottom: 4px;
}

.metric-value {
  display: block;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 16px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

.action-btn {
  align-self: flex-start;
  height: 36px;
  padding: 0 14px;
  border-radius: 10px;
  border: none;
  background: var(--accent);
  color: #ffffff;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
}

.action-btn:hover {
  opacity: 0.92;
}
`,
      },
      {
        path: 'app.js',
        language: 'javascript',
        content: `const promptEl = document.getElementById('prompt-input');
const rateEl = document.getElementById('rate-input');
const outputEl = document.getElementById('output-tokens');
const tokensOut = document.getElementById('m-tokens');
const charsOut = document.getElementById('m-chars');
const costOut = document.getElementById('m-cost');
const logBtn = document.getElementById('log-btn');

function computeSnapshot() {
  const text = (promptEl.value || '').trim();
  const chars = text.length;
  const inputTokens = chars > 0 ? Math.max(1, Math.ceil(chars / 4)) : 0;
  const outputTokens = Math.max(0, Number(outputEl.value) || 0);
  const ratePerMillion = Math.max(0, Number(rateEl.value) || 0);
  const estimatedCost = ((inputTokens + outputTokens) / 1_000_000) * ratePerMillion;

  return { chars, inputTokens, outputTokens, estimatedCost };
}

function render() {
  const snap = computeSnapshot();
  tokensOut.textContent = String(snap.inputTokens);
  charsOut.textContent = String(snap.chars);
  costOut.textContent = '$' + snap.estimatedCost.toFixed(5);
}

promptEl.addEventListener('input', render);
rateEl.addEventListener('input', render);
outputEl.addEventListener('input', render);

logBtn.addEventListener('click', () => {
  const snap = computeSnapshot();
  console.log('Estimator snapshot:', snap);
});

render();
console.info('Preview ready. Try editing app.js or asking an AI model to add features.');
`,
      },
    ],
  },
  {
    id: 'js-sandbox',
    name: 'JavaScript Sandbox',
    description: 'Runnable JavaScript files with live console output and execution timing.',
    badge: 'JS Runner',
    entryFile: 'main.js',
    files: [
      {
        path: 'main.js',
        language: 'javascript',
        content: `// Runs directly in the isolated browser sandbox.
// Press Run (Ctrl/Cmd + Enter) to see console output.

const samples = [
  { route: '/api/v1/chat/completions', latencyMs: 142, ok: true },
  { route: '/api/v1/chat/completions', latencyMs: 118, ok: true },
  { route: '/api/v1/messages', latencyMs: 185, ok: true },
  { route: '/api/v1/chat/completions', latencyMs: 410, ok: false },
  { route: '/api/v1/models', latencyMs: 36, ok: true },
];

const report = summarizeTelemetry(samples);
console.log('Telemetry summary:', report);
`,
      },
      {
        path: 'utils.js',
        language: 'javascript',
        content: `function summarizeTelemetry(entries) {
  const total = entries.length;
  const okCount = entries.filter((e) => e.ok).length;
  const sortedLatencies = entries.map((e) => e.latencyMs).sort((a, b) => a - b);
  const p95Index = Math.min(sortedLatencies.length - 1, Math.floor(sortedLatencies.length * 0.95));
  const avgMs = Math.round(
    sortedLatencies.reduce((sum, v) => sum + v, 0) / Math.max(1, total)
  );

  return {
    totalRequests: total,
    successRate: Number(((okCount / Math.max(1, total)) * 100).toFixed(1)),
    avgLatencyMs: avgMs,
    p95LatencyMs: sortedLatencies[p95Index] || 0,
  };
}
`,
      },
    ],
  },
  {
    id: 'ts-gateway',
    name: 'TypeScript API Client',
    description: 'Type-safe OpenAI-compatible client starter pointing at Aether /api/v1.',
    badge: 'TypeScript',
    entryFile: 'client.ts',
    files: [
      {
        path: 'client.ts',
        language: 'typescript',
        content: `import type { ChatCompletionRequest, ChatCompletionResponse } from './types';

export async function runCompletion(
  apiKey: string,
  baseUrl: string,
  request: ChatCompletionRequest
): Promise<ChatCompletionResponse> {
  const response = await fetch(\`\${baseUrl.replace(/\\/$/, '')}/chat/completions\`, {
    method: 'POST',
    headers: {
      Authorization: \`Bearer \${apiKey}\`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(request),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(\`Gateway request failed (\${response.status}): \${text}\`);
  }

  return (await response.json()) as ChatCompletionResponse;
}
`,
      },
      {
        path: 'types.ts',
        language: 'typescript',
        content: `export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatCompletionRequest {
  /** Any published slug from GET /api/v1/models or "auto". */
  model: string;
  messages: ChatMessage[];
  temperature?: number;
  max_tokens?: number;
}

export interface ChatCompletionResponse {
  id: string;
  model: string;
  choices: Array<{
    index: number;
    message: ChatMessage;
    finish_reason: string | null;
  }>;
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}
`,
      },
      {
        path: 'README.md',
        language: 'markdown',
        content: `# Aether TypeScript Client

This workspace starter contains a lightweight typed wrapper around \`/api/v1/chat/completions\`.

## Ideas to ask the AI assistant
- Add SSE streaming support with an \`AsyncGenerator<string>\`
- Add automatic retry with exponential backoff on HTTP 429 and 502
- Write unit tests for \`runCompletion\` with mocked \`fetch\`
`,
      },
    ],
  },
  {
    id: 'python-script',
    name: 'Python Automation',
    description: 'Clean Python starter for prototyping scripts, algorithms, and API calls.',
    badge: 'Python',
    entryFile: 'main.py',
    files: [
      {
        path: 'main.py',
        language: 'python',
        content: `import os
import json
import urllib.request


def call_gateway(prompt: str, model: str = "auto") -> str:
    base_url = os.environ.get("AETHER_BASE_URL", "https://obasi-ai.vercel.app/api/v1")
    api_key = os.environ["AETHER_API_KEY"]

    payload = json.dumps({
        "model": model,
        "messages": [{"role": "user", "content": prompt}],
        "temperature": 0.2,
    }).encode("utf-8")

    req = urllib.request.Request(
        f"{base_url.rstrip('/')}/chat/completions",
        data=payload,
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        },
        method="POST",
    )

    with urllib.request.urlopen(req, timeout=30) as resp:
        body = json.loads(resp.read().decode("utf-8"))
        return body["choices"][0]["message"]["content"]


if __name__ == "__main__":
    print(call_gateway("List 3 best practices for resilient API retries."))
`,
      },
      {
        path: 'README.md',
        language: 'markdown',
        content: `# Python Gateway Starter

Use the AI Coding Assistant on the right to:
- Add \`pytest\` unit tests
- Refactor this script to async \`httpx\` with streaming
- Add CLI flags with \`argparse\`
`,
      },
    ],
  },
];

export function cloneTemplateFiles(templateId: string): WorkspaceTemplate {
  const found = WORKSPACE_TEMPLATES.find((t) => t.id === templateId) || WORKSPACE_TEMPLATES[0];
  return {
    ...found,
    files: found.files.map((f) => ({ ...f })),
  };
}

/**
 * Extracts file-scoped code blocks from an AI markdown reply so users can review diffs
 * and apply changes directly into the workspace with one click.
 *
 * Supported fence info formats:
 *   ```html file="index.html"
 *   ```ts title="src/client.ts"
 *   ```js path=app.js
 *   ```typescript:client.ts
 * Or a leading file marker on line 1 of the block:
 *   // file: app.js
 *   /* file: styles.css *\/
 *   # file: main.py
 *   <!-- file: index.html -->
 */
export function extractFileEdits(
  markdown: string,
  existingFiles: WorkspaceFile[],
  activeFilePath?: string
): ParsedCodeArtifact[] {
  if (!markdown) return [];

  const existingPaths = new Set(existingFiles.map((f) => f.path));
  const byPath = new Map<string, ParsedCodeArtifact>();

  const fenceRegex = /```([^\n`]*)\n([\s\S]*?)```/g;
  const rawBlocks: Array<{ info: string; body: string }> = [];

  let match: RegExpExecArray | null;
  while ((match = fenceRegex.exec(markdown)) !== null) {
    rawBlocks.push({
      info: (match[1] || '').trim(),
      body: match[2] || '',
    });
  }

  for (const block of rawBlocks) {
    const { info, body } = block;
    let rawPath: string | null = null;
    let langToken = '';
    let content = body;

    // 1. Explicit attribute in fence header: file="...", title="...", path="..."
    const attrMatch = info.match(/(?:file|path|filename|title)\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s]+))/i);
    if (attrMatch) {
      rawPath = attrMatch[1] || attrMatch[2] || attrMatch[3] || null;
      langToken = info.split(/\s+/)[0] || '';
    } else if (/^[a-zA-Z0-9_-]+:[^\s]+$/.test(info)) {
      // 2. Colon form: ```js:app.js or ```ts:src/client.ts
      const idx = info.indexOf(':');
      langToken = info.slice(0, idx);
      rawPath = info.slice(idx + 1);
    } else {
      const parts = info.split(/\s+/).filter(Boolean);
      langToken = parts[0] || '';
      // 3. Second token looks like a filename: ```javascript app.js
      if (parts.length >= 2 && /[./]/.test(parts[1])) {
        rawPath = parts[1].replace(/^["']|["']$/g, '');
      }
    }

    // 4. Leading comment line inside code block: // file: app.js | # file: main.py | <!-- file: index.html -->
    if (!rawPath) {
      const firstNewline = content.indexOf('\n');
      const firstLine = (firstNewline === -1 ? content : content.slice(0, firstNewline)).trim();
      const commentMatch = firstLine.match(
        /^(?:\/\/|#|\/\*|<!--)\s*(?:file|filepath|path)\s*:\s*([^\s*<>]+)\s*(?:\*\/|-->)?$/i
      );
      if (commentMatch?.[1]) {
        rawPath = commentMatch[1];
        content = firstNewline === -1 ? '' : content.slice(firstNewline + 1);
      }
    }

    let inferredFromActive = false;
    if (!rawPath && rawBlocks.length === 1 && activeFilePath) {
      const activeLang = detectLanguage(activeFilePath);
      const blockLang = normalizeLanguage(langToken);
      if (blockLang !== 'plaintext' && blockLang === activeLang) {
        rawPath = activeFilePath;
        inferredFromActive = true;
      }
    }

    if (!rawPath) continue;
    const safePath = sanitizeFilePath(rawPath);
    if (!safePath) continue;

    const normalizedContent = content.endsWith('\n') ? content : `${content}\n`;
    const language =
      detectLanguage(safePath) !== 'plaintext'
        ? detectLanguage(safePath)
        : normalizeLanguage(langToken);

    byPath.set(safePath, {
      path: safePath,
      language,
      content: normalizedContent,
      isNew: !existingPaths.has(safePath),
      inferredFromActive,
    });
  }

  return Array.from(byPath.values());
}

/**
 * Computes a compact line-by-line diff between two file strings.
 * Uses LCS for typical source files and gracefully degrades for very large files.
 */
export function computeLineDiff(before: string, after: string): LineDiffSummary {
  const a = before ? before.replace(/\r\n/g, '\n').split('\n') : [];
  const b = after ? after.replace(/\r\n/g, '\n').split('\n') : [];

  // Guard quadratic memory on huge files (> 600 lines each)
  if (a.length * b.length > 360_000) {
    const lines: DiffLine[] = [
      ...a.map((line, i) => ({ type: 'del' as const, line, oldNum: i + 1 })),
      ...b.map((line, i) => ({ type: 'add' as const, line, newNum: i + 1 })),
    ];
    return { lines, added: b.length, removed: a.length };
  }

  const m = a.length;
  const n = b.length;
  const dp: Uint16Array[] = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const lines: DiffLine[] = [];
  let i = 0;
  let j = 0;
  let added = 0;
  let removed = 0;

  while (i < m && j < n) {
    if (a[i] === b[j]) {
      lines.push({ type: 'same', line: a[i], oldNum: i + 1, newNum: j + 1 });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      lines.push({ type: 'del', line: a[i], oldNum: i + 1 });
      removed++;
      i++;
    } else {
      lines.push({ type: 'add', line: b[j], newNum: j + 1 });
      added++;
      j++;
    }
  }

  while (i < m) {
    lines.push({ type: 'del', line: a[i], oldNum: i + 1 });
    removed++;
    i++;
  }
  while (j < n) {
    lines.push({ type: 'add', line: b[j], newNum: j + 1 });
    added++;
    j++;
  }

  return { lines, added, removed };
}

function escapeClosingScript(source: string): string {
  return source.replace(/<\/script/gi, '<\\/script');
}

function buildConsoleBridgeScript(sessionId: string): string {
  const safeSession = JSON.stringify(sessionId);
  return `<script>
(function () {
  var SID = ${safeSession};
  function formatArg(val) {
    if (val instanceof Error) return val.stack || val.message || String(val);
    if (typeof val === 'string') return val;
    if (typeof val === 'undefined') return 'undefined';
    if (val === null) return 'null';
    if (typeof val === 'object') {
      try {
        var seen = new WeakSet();
        return JSON.stringify(val, function (_k, v) {
          if (typeof v === 'object' && v !== null) {
            if (seen.has(v)) return '[Circular]';
            seen.add(v);
          }
          return v;
        }, 2);
      } catch (e) {
        return String(val);
      }
    }
    return String(val);
  }
  function emit(level, args) {
    try {
      var text = Array.prototype.map.call(args, formatArg).join(' ');
      window.parent.postMessage({ source: 'aether-workspace-preview', sessionId: SID, level: level, text: text }, '*');
    } catch (_) {}
  }
  ['log', 'info', 'warn', 'error'].forEach(function (lvl) {
    var orig = console[lvl];
    console[lvl] = function () {
      emit(lvl, arguments);
      if (orig) return orig.apply(console, arguments);
    };
  });
  window.addEventListener('error', function (ev) {
    var loc = ev.lineno ? ' (line ' + ev.lineno + ')' : '';
    emit('error', [(ev.message || 'Runtime error') + loc]);
  });
  window.addEventListener('unhandledrejection', function (ev) {
    emit('error', ['Unhandled promise rejection:', ev.reason]);
  });
})();
</script>`;
}

function resolveRelativeAsset(ref: string, filesByPath: Map<string, WorkspaceFile>): WorkspaceFile | null {
  const clean = ref.trim().replace(/^\.\//, '').replace(/^\//, '').split('?')[0].split('#')[0];
  if (!clean) return null;
  if (filesByPath.has(clean)) return filesByPath.get(clean) || null;
  for (const [path, file] of filesByPath.entries()) {
    if (path === clean || path.endsWith(`/${clean}`)) return file;
  }
  return null;
}

/**
 * Bundles virtual workspace files into an isolated srcDoc HTML document or
 * declares the appropriate non-HTML preview mode (`markdown`, `json`, `static`).
 */
export function buildPreviewDocument(
  files: WorkspaceFile[],
  activePath: string,
  sessionId: string
): PreviewBundle {
  const active = files.find((f) => f.path === activePath) || files[0];
  if (!active) {
    return { mode: 'static', html: '', entryPath: '' };
  }

  const filesByPath = new Map(files.map((f) => [f.path, f]));

  // Active markdown or JSON files get dedicated native previews if there is no HTML app or when viewing them directly
  const htmlEntry =
    (active.language === 'html' ? active : null) ||
    files.find((f) => f.path === 'index.html') ||
    files.find((f) => f.language === 'html');

  if (htmlEntry) {
    let html = htmlEntry.content;
    const bridge = buildConsoleBridgeScript(sessionId);

    // Inline local <link rel="stylesheet" href="...">
    html = html.replace(
      /<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*\/?>/gi,
      (full, href: string) => {
        if (/^https?:\/\//i.test(href)) return full;
        const cssFile = resolveRelativeAsset(href, filesByPath);
        if (!cssFile) return full;
        return `<style data-file="${cssFile.path}">\n${cssFile.content}\n</style>`;
      }
    );
    html = html.replace(
      /<link\b[^>]*href=["']([^"']+)["'][^>]*rel=["']stylesheet["'][^>]*\/?>/gi,
      (full, href: string) => {
        if (/^https?:\/\//i.test(href)) return full;
        const cssFile = resolveRelativeAsset(href, filesByPath);
        if (!cssFile) return full;
        return `<style data-file="${cssFile.path}">\n${cssFile.content}\n</style>`;
      }
    );

    // Inline local <script src="..."></script>
    html = html.replace(
      /<script\b[^>]*src=["']([^"']+)["'][^>]*>\s*<\/script>/gi,
      (full, src: string) => {
        if (/^https?:\/\//i.test(src)) return full;
        const jsFile = resolveRelativeAsset(src, filesByPath);
        if (!jsFile) return full;
        return `<script data-file="${jsFile.path}">\n${escapeClosingScript(jsFile.content)}\n</script>`;
      }
    );

    if (/<head[^>]*>/i.test(html)) {
      html = html.replace(/<head[^>]*>/i, (m) => `${m}\n${bridge}`);
    } else if (/<html[^>]*>/i.test(html)) {
      html = html.replace(/<html[^>]*>/i, (m) => `${m}\n<head>${bridge}</head>`);
    } else {
      html = `<!DOCTYPE html><html><head>${bridge}</head><body>${html}</body></html>`;
    }

    return { mode: 'html', html, entryPath: htmlEntry.path };
  }

  if (active.language === 'markdown') {
    return { mode: 'markdown', html: '', entryPath: active.path };
  }

  if (active.language === 'json') {
    return { mode: 'json', html: '', entryPath: active.path };
  }

  const jsEntry =
    (active.language === 'javascript' ? active : null) ||
    files.find((f) => f.path === 'main.js') ||
    files.find((f) => f.language === 'javascript');

  if (jsEntry) {
    const helperScripts = files
      .filter((f) => f.language === 'javascript' && f.path !== jsEntry.path)
      .map((f) => `// --- ${f.path} ---\n${f.content}`)
      .join('\n\n');

    const combinedCode = `${helperScripts}\n\n// --- ${jsEntry.path} ---\n${jsEntry.content}`;
    const bridge = buildConsoleBridgeScript(sessionId);

    const runnerHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Aether JS Sandbox</title>
  ${bridge}
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      background: #111113;
      color: #ededed;
      padding: 18px;
      font-size: 12.5px;
      line-height: 1.6;
    }
    .hdr {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding-bottom: 10px;
      margin-bottom: 12px;
      border-bottom: 1px solid rgba(237,237,237,0.1);
      color: #9a9aa0;
      font-size: 11.5px;
    }
    .ok { color: #4cc38a; }
    .err { color: #ef5f63; }
    .line {
      padding: 6px 10px;
      border-radius: 8px;
      margin-bottom: 6px;
      white-space: pre-wrap;
      word-break: break-word;
      background: #19191b;
      border: 1px solid rgba(237,237,237,0.08);
    }
    .line.warn { border-color: rgba(234,179,8,0.35); color: #eab308; }
    .line.error { border-color: rgba(239,95,99,0.35); color: #ef5f63; }
    .empty { color: #8e8e94; }
  </style>
</head>
<body>
  <div class="hdr">
    <span>Sandbox runner · ${jsEntry.path}</span>
    <span id="status" class="ok">Running</span>
  </div>
  <div id="out"></div>
  <script>
    (function () {
      var out = document.getElementById('out');
      var statusEl = document.getElementById('status');
      var count = 0;
      function append(level, text) {
        count++;
        var div = document.createElement('div');
        div.className = 'line ' + level;
        div.textContent = text;
        out.appendChild(div);
      }
      ['log', 'info', 'warn', 'error'].forEach(function (lvl) {
        var prev = console[lvl];
        console[lvl] = function () {
          var formatted = Array.prototype.map.call(arguments, function (a) {
            if (a instanceof Error) return a.stack || a.message;
            if (typeof a === 'object' && a !== null) {
              try { return JSON.stringify(a, null, 2); } catch (_) { return String(a); }
            }
            return String(a);
          }).join(' ');
          append(lvl, formatted);
          if (prev) return prev.apply(console, arguments);
        };
      });
      var started = performance.now();
      try {
${escapeClosingScript(combinedCode)}
        var ms = Math.max(1, Math.round(performance.now() - started));
        statusEl.textContent = 'Completed in ' + ms + ' ms';
        if (count === 0) {
          var empty = document.createElement('p');
          empty.className = 'empty';
          empty.textContent = 'Script exited cleanly with no console output. Use console.log(...) to inspect values.';
          out.appendChild(empty);
        }
      } catch (err) {
        statusEl.className = 'err';
        statusEl.textContent = 'Runtime error';
        console.error(err);
      }
    })();
  </script>
</body>
</html>`;

    return { mode: 'js', html: runnerHtml, entryPath: jsEntry.path };
  }

  return { mode: 'static', html: '', entryPath: active.path };
}
