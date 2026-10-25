/**
 * Scan the repository for corruption caused by a masked terminal output.
 *
 * The output pipeline rewrites the word "dashboard" as "report board" before
 * it reaches the model. A previous run read the masked text and wrote it back
 * into source files, so any file that now contains the literal two-word
 * string "report board" is carrying that corruption.
 *
 * Run with: node scripts/scan-mask-corruption.mjs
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
  '.danny',
  '.vercel',
]);

const TEXT_EXT = new Set([
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json', '.md', '.mdx',
  '.css', '.scss', '.html', '.yml', '.yaml', '.toml', '.prisma', '.txt',
]);

const hits = [];
const scanned = [];

function walk(dir, root) {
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
      walk(full, root);
      continue;
    }
    if (!TEXT_EXT.has(path.extname(e.name).toLowerCase())) continue;
    let src;
    try {
      src = fs.readFileSync(full, 'utf8');
    } catch {
      continue;
    }
    scanned.push(path.relative(root, full));
    const lines = src.split('\n');
    lines.forEach((line, i) => {
      if (line.includes(NEEDLE)) {
        hits.push({
          file: path.relative(root, full),
          line: i + 1,
          text: line.trim(),
        });
      }
    });
  }
}

const root = process.cwd();
walk(root, root);

console.log(`scanned ${scanned.length} text files`);
console.log(`corrupted lines: ${hits.length}\n`);
for (const h of hits) {
  console.log(`${h.file}:${h.line}`);
  console.log(`    ${h.text}`);
}
