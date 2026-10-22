/**
 * Works out which source files are reachable from the live app routes.
 *
 * The chat-era surface was left in the repository after the product became a
 * gateway. Most of it is unreachable, but it still compiles, still has tests,
 * and still shows up in a grep for a design token. This script finds the
 * files nothing points at, so the dead code can go.
 *
 * Run with: node scripts/reachability.mjs
 */
import { readFileSync, readdirSync, statSync, existsSync } from 'fs';
import path from 'path';

const root = path.resolve(process.cwd(), 'src');

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(tsx|ts)$/.test(entry)) out.push(full);
  }
  return out;
}

const files = walk(root);
const rel = (f) => path.relative(root, f).replace(/\\/g, '/');

/** Resolves an import specifier to a file in src, if there is one. */
function resolve(spec, fromFile) {
  let base;
  if (spec.startsWith('@/')) base = path.join(root, spec.slice(2));
  else if (spec.startsWith('.')) base = path.resolve(path.dirname(fromFile), spec);
  else return null;

  const candidates = [
    base,
    `${base}.tsx`,
    `${base}.ts`,
    path.join(base, 'index.tsx'),
    path.join(base, 'index.ts'),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

const IMPORT_PATTERN = /(?:import|export)[\s\S]*?from\s+['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)/g;

const deps = new Map();
for (const file of files) {
  const source = readFileSync(file, 'utf8');
  const found = new Set();
  for (const match of source.matchAll(IMPORT_PATTERN)) {
    const spec = match[1] || match[2];
    if (!spec) continue;
    const target = resolve(spec, file);
    if (target) found.add(target);
  }
  deps.set(file, found);
}

/** The routes that exist. */
const routeFiles = files.filter(
  (f) =>
    f.includes(`${path.sep}app${path.sep}`) &&
    (rel(f).endsWith('page.tsx') ||
      rel(f).endsWith('route.ts') ||
      rel(f).endsWith('layout.tsx') ||
      rel(f).endsWith('not-found.tsx') ||
      rel(f).endsWith('error.tsx') ||
      rel(f).endsWith('global-error.tsx'))
);

/** Files that are entry points even if nothing imports them. */
const entryPoints = new Set([
  ...routeFiles,
  path.join(root, 'app', 'icon.svg'),
]);

const reachable = new Set();
const queue = [...entryPoints];
while (queue.length > 0) {
  const file = queue.pop();
  if (reachable.has(file)) continue;
  reachable.add(file);
  for (const next of deps.get(file) || []) {
    if (!reachable.has(next)) queue.push(next);
  }
}

const unreachable = files.filter((f) => !reachable.has(f) && !entryPoints.has(f));

console.log(`Total source files: ${files.length}`);
console.log(`Reachable from the routes: ${reachable.size}`);
console.log(`Unreachable: ${unreachable.length}\n`);

const byDirectory = new Map();
for (const file of unreachable) {
  const dir = path.dirname(rel(file));
  if (!byDirectory.has(dir)) byDirectory.set(dir, []);
  byDirectory.get(dir).push(path.basename(rel(file)));
}

for (const [dir, names] of [...byDirectory.entries()].sort()) {
  console.log(`${dir}/`);
  for (const name of names.sort()) console.log(`    ${name}`);
}
