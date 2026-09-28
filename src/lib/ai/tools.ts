export interface ToolDefinition {
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, { type: string; description: string }>;
    required?: string[];
    additionalProperties?: boolean;
  };
}

export const TOOLS: ToolDefinition[] = [
  {
    name: 'run_javascript',
    description:
      'Execute a short JavaScript snippet in a sandbox and return the result. Use for computation, data transformation, or quick algorithms.',
    parameters: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'JavaScript to run. Use `return` to output a value.' },
      },
      required: ['code'],
      additionalProperties: false,
    },
  },
  {
    name: 'calculator',
    description: 'Evaluate a mathematical expression safely and return the numeric result.',
    parameters: {
      type: 'object',
      properties: {
        expression: { type: 'string', description: 'A math expression, e.g. "12 * (3 + 4) / 2".' },
      },
      required: ['expression'],
      additionalProperties: false,
    },
  },
  {
    name: 'get_current_time',
    description: 'Get the current date and time in a given IANA time zone (default UTC).',
    parameters: {
      type: 'object',
      properties: {
        timezone: { type: 'string', description: 'IANA time zone, e.g. "Europe/London". Optional.' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'fetch_url',
    description: 'Fetch the text content of a public URL (http/https) and return a trimmed excerpt.',
    parameters: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'The absolute URL to fetch.' },
      },
      required: ['url'],
      additionalProperties: false,
    },
  },
  {
    name: 'web_search',
    description: 'Search the web for current information. Returns a summary of results with sources.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'The search query.' },
      },
      required: ['query'],
      additionalProperties: false,
    },
  },
  {
    name: 'generate_image',
    description: 'Generate an image from a text description using a free image generation API.',
    parameters: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: 'A detailed description of the image to generate.' },
      },
      required: ['prompt'],
      additionalProperties: false,
    },
  },
  {
    name: 'run_code',
    description: 'Run code in a remote sandbox (Piston) supporting many languages. Use for heavier or untrusted code.',
    parameters: {
      type: 'object',
      properties: {
        language: { type: 'string', description: 'Programming language (e.g., python, javascript, typescript, rust, go, cpp, java).' },
        code: { type: 'string', description: 'The code to execute.' },
      },
      required: ['language', 'code'],
      additionalProperties: false,
    },
  },
];

export interface ToolCall {
  tool: string;
  arguments: Record<string, unknown>;
}

export interface ToolResult {
  tool: string;
  ok: boolean;
  result: string;
}

export interface ToolCallDelta {
  index: number;
  id?: string;
  type: 'function';
  function: {
    name?: string;
    arguments?: string;
  };
}

export function toOpenAITools(definitions: ToolDefinition[] = TOOLS) {
  return definitions.map((t) => ({
    type: 'function' as const,
    function: {
      name: t.name,
      description: t.description,
      parameters: t.parameters,
    },
  }));
}

const JS_TIMEOUT_MS = 1500;
const FETCH_TIMEOUT_MS = 8000;
const MAX_FETCH_CHARS = 6000;

function runJavascript(code: string): string {
  const banned = /\b(require|import|process|globalThis|global|window|document|fetch|XMLHttpRequest|eval|Function|WebAssembly)\b/;
  if (banned.test(code)) {
    throw new Error('This sandbox does not allow host or module access.');
  }

  const sandbox: Record<string, unknown> = {
    Math,
    JSON,
    Date,
    Number,
    String,
    Boolean,
    Array,
    Object,
    RegExp,
    Map,
    Set,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
  };

  const keys = Object.keys(sandbox);
  const values = keys.map((k) => sandbox[k]);

  const wrapped = `"use strict";\n${code}`;
  const fn = new Function(...keys, wrapped);

  const start = Date.now();
  const out = fn(...values);
  if (Date.now() - start > JS_TIMEOUT_MS * 4) {
    throw new Error('Execution took too long.');
  }

  return typeof out === 'string' ? out : JSON.stringify(out);
}

function calculator(expression: string): string {
  if (!/^[\d\s+\-*/().%^]+$/.test(expression)) {
    throw new Error('Only numbers and + - * / ( ) % ^ are allowed.');
  }
  const sanitized = expression.replace(/\^/g, '**');
  const fn = new Function(`"use strict"; return (${sanitized});`);
  const out = fn();
  if (typeof out !== 'number' || !Number.isFinite(out)) {
    throw new Error('Expression did not evaluate to a finite number.');
  }
  return String(out);
}

function getCurrentTime(timezone?: string): string {
  const tz = timezone && timezone.trim() ? timezone.trim() : 'UTC';
  const now = new Date();
  try {
    const formatted = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      dateStyle: 'full',
      timeStyle: 'long',
    }).format(now);
    return `${formatted} (${tz})`;
  } catch {
    throw new Error(`Unknown time zone: ${tz}`);
  }
}

async function fetchUrl(url: string): Promise<string> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('Invalid URL.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http and https URLs are allowed.');
  }
  if (
    parsed.hostname === 'localhost' ||
    parsed.hostname === '127.0.0.1' ||
    parsed.hostname.endsWith('.local') ||
    parsed.hostname.startsWith('169.254.') ||
    /^10\./.test(parsed.hostname) ||
    /^192\.168\./.test(parsed.hostname)
  ) {
    throw new Error('Local and private network addresses are blocked.');
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'AetherBot/1.0' },
    });
    const text = await res.text();
    const stripped = text
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return `${res.status} ${parsed.hostname}\n${stripped.slice(0, MAX_FETCH_CHARS)}`;
  } finally {
    clearTimeout(timeout);
  }
}

async function webSearch(query: string): Promise<string> {
  const tavilyKey = process.env.TAVILY_API_KEY;
  if (tavilyKey) {
    const res = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: tavilyKey,
        query,
        max_results: 5,
        include_answer: true,
      }),
    });
    if (!res.ok) throw new Error(`Search failed (${res.status}).`);
    const data = await res.json();
    let out = data.answer ? `Answer: ${data.answer}\n\n` : '';
    (data.results || []).forEach((r: { title: string; url: string; content: string }, i: number) => {
      out += `${i + 1}. ${r.title}\n${r.url}\n${(r.content || '').slice(0, 300)}\n\n`;
    });
    return out.trim() || 'No results.';
  }

  const ddgUrl = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1`;
  const res = await fetch(ddgUrl);
  if (!res.ok) throw new Error(`Search failed (${res.status}). Add TAVILY_API_KEY for better results.`);
  const data = await res.json();
  let out = data.AbstractText ? `Answer: ${data.AbstractText}\n\n` : '';
  (data.RelatedTopics || []).slice(0, 5).forEach(
    (t: { Text?: string; FirstURL?: string }, i: number) => {
      if (t.Text && t.FirstURL) out += `${i + 1}. ${t.Text}\n${t.FirstURL}\n\n`;
    }
  );
  return out.trim() || 'No results.';
}

function generateImage(prompt: string): string {
  const seed = Math.floor(Math.random() * 1_000_000);
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(
    prompt
  )}?width=1024&height=1024&nologo=true&seed=${seed}`;
  return `![${prompt}](${url})`;
}

const PISTON_LANG_MAP: Record<string, string> = {
  python: 'python',
  python3: 'python',
  py: 'python',
  javascript: 'javascript',
  js: 'javascript',
  node: 'javascript',
  typescript: 'typescript',
  ts: 'typescript',
  bash: 'bash',
  shell: 'bash',
  c: 'c',
  cpp: 'c++',
  'c++': 'c++',
  java: 'java',
  go: 'go',
  rust: 'rust',
  ruby: 'ruby',
  php: 'php',
};

async function runCode(language: string, code: string): Promise<string> {
  const lang = PISTON_LANG_MAP[language.toLowerCase()] || language.toLowerCase();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    const res = await fetch('https://emkc.org/api/v2/piston/execute', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        language: lang,
        version: '*',
        files: [{ content: code }],
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Sandbox error (${res.status}): ${text.slice(0, 200)}`);
    }
    const data = await res.json();
    const run = data.run || {};
    const stdout = (run.stdout || '').slice(0, 6000);
    const stderr = (run.stderr || '').slice(0, 2000);
    return [stdout && `stdout:\n${stdout}`, stderr && `stderr:\n${stderr}`]
      .filter(Boolean)
      .join('\n\n') || '(no output)';
  } finally {
    clearTimeout(timeout);
  }
}

export async function executeTool(call: ToolCall): Promise<ToolResult> {
  const args = call.arguments || {};
  try {
    switch (call.tool) {
      case 'run_javascript':
        return { tool: call.tool, ok: true, result: runJavascript(String(args.code ?? '')) };
      case 'calculator':
        return { tool: call.tool, ok: true, result: calculator(String(args.expression ?? '')) };
      case 'get_current_time':
        return { tool: call.tool, ok: true, result: getCurrentTime(args.timezone as string | undefined) };
      case 'fetch_url':
        return { tool: call.tool, ok: true, result: await fetchUrl(String(args.url ?? '')) };
      case 'web_search':
        return { tool: call.tool, ok: true, result: await webSearch(String(args.query ?? '')) };
      case 'generate_image':
        return { tool: call.tool, ok: true, result: generateImage(String(args.prompt ?? '')) };
      case 'run_code':
        return {
          tool: call.tool,
          ok: true,
          result: await runCode(String(args.language ?? 'python'), String(args.code ?? '')),
        };
      default:
        return { tool: call.tool, ok: false, result: `Unknown tool: ${call.tool}` };
    }
  } catch (err) {
    return { tool: call.tool, ok: false, result: (err as Error).message };
  }
}

export function parseToolCall(text: string): ToolCall | null {
  const match = text.match(/\{"tool"\s*:\s*"[^"]+"\s*,\s*"arguments"\s*:\s*\{[\s\S]*?\}\s*\}/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[0]);
    if (typeof parsed.tool === 'string' && typeof parsed.arguments === 'object') {
      return parsed as ToolCall;
    }
  } catch {
    return null;
  }
  return null;
}