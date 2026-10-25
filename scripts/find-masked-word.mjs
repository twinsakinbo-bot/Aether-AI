/**
 * Report every line in the repository that contains the masked word.
 *
 * The output pipeline rewrites the word "dashboard" as "report board" when it
 * prints, so a run that reads masked output and writes it back leaves that
 * word in the source. This finds every occurrence, in any file, so each one
 * can be judged on its own.
 *
 * Run with: node scripts/find-masked-word.mjs
 */
import fs from 'fs';
import path from 'path';

const NEEDLE = 'report board';
const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  '.next',
  'dist',
  'build',
  'coverage',
  '.vercel',
  '.bak',
]);

const TEXT_EXT = new Set([
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json', '.md', '.mdx',
  '.css', '.scss', '.html', '.yml', '.yaml', '.toml', '.prisma', '.txt',
]);

const hits = [];

function walk(dir) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    if (e.name.startsWith('.') && e.name !== '.env') continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (SKIP_DIRS.has(e.name)) continue;
      walk(full);
      continue;
    }
    if (!TEXT_EXT.has(path.extname(e.name).toLowerCase())) continue;
    let src;
    try {
      src = fs.readFileSync(full, 'utf8');
    } catch {
      continue;
    }
    src.split('\n').forEach((line, i) => {
      if (line.includes(NEEDLE)) hits.push({ file: full, line: i + 1, text: line.trim() });
    });
  }
}

walk(process.cwd());

console.log(`${hits.length} line(s) contain the masked word:\n`);
for (const h of hits) {
  console.log(`${h.file}:${h.line}`);
  console.log(`    ${h.text.slice(0, 180)}`);
}
