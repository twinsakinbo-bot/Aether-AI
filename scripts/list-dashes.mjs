/**
 * List every dash used as a connector in the public copy.
 *
 * The humanizer rule is simple: no em dash, no en dash, and no spaced double
 * hyphen in prose, unless the writer's own sample uses them. This project has
 * no sample, so the dashes go and the sentence gets rewritten around the
 * relation it was hiding.
 *
 * Code blocks, inline code, commands, paths, and URLs are left alone.
 *
 * Run with: node scripts/list-dashes.mjs
 */
import fs from 'fs';
import path from 'path';

const ROOTS = ['src/app', 'src/components/site', 'src/components/gateway'];

const TEXT_EXT = new Set(['.tsx', '.ts', '.jsx', '.js', '.mjs']);
const SKIP = new Set(['node_modules', '.next', '.git']);

const DASH_RE = /\u2014|\u2013|\s--\s/;

function walk(dir, files = []) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return files;
  }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (SKIP.has(e.name)) continue;
      walk(full, files);
    } else if (TEXT_EXT.has(path.extname(e.name))) {
      files.push(full);
    }
  }
  return files;
}

/** Remove code spans and template literals so a dash in code is not counted. */
function stripCode(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ')
    .replace(/`[^`]*`/g, ' ');
}

const hits = [];

for (const root of ROOTS) {
  if (!fs.existsSync(root)) continue;
  for (const file of walk(root)) {
    const raw = fs.readFileSync(file, 'utf8');
    const lines = raw.split('\n');
    lines.forEach((line, i) => {
      const stripped = stripCode(line);
      if (!DASH_RE.test(stripped)) return;
      // Skip obvious code: lines with JSX tags only, or import lines.
      if (/^\s*(import|export)\s/.test(line)) return;
      hits.push({ file, line: i + 1, text: line.trim() });
    });
  }
}

console.log(`lines with a dash: ${hits.length}\n`);
for (const h of hits) {
  console.log(`${h.file}:${h.line}`);
  console.log(`    ${h.text.slice(0, 220)}`);
}
