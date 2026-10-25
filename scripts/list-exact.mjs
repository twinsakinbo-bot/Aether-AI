/**
 * Print the exact on-disk filenames and their hex, for case-sensitive checks.
 *
 * Windows and macOS filesystems are case-insensitive, so two files that differ
 * only in case collide in the Explorer and in git status. TypeScript resolves
 * them as two distinct files and reports TS1149. This lists what is really
 * there, byte by byte.
 *
 * Run with: node scripts/list-exact.mjs <dir>
 */
import fs from 'fs';
import path from 'path';

const hex = (s) => Buffer.from(s, 'utf8').toString('hex');

const target = process.argv[2] || '.';
const entries = fs.readdirSync(target, { withFileTypes: true });

console.log(`=== entries in ${target} ===`);
for (const e of entries) {
  const nameHex = hex(e.name);
  console.log(`  ${e.isDirectory() ? 'DIR ' : 'FILE'} hex=${nameHex}`);
  console.log(`       len=${e.name.length} name=${JSON.stringify(e.name)}`);
}

// Detect case-only duplicates among siblings.
const byLower = new Map();
for (const e of entries) {
  const k = e.name.toLowerCase();
  if (!byLower.has(k)) byLower.set(k, []);
  byLower.get(k).push(e.name);
}
console.log('\n=== case-insensitive collisions ===');
let found = false;
for (const [k, names] of byLower) {
  if (names.length > 1) {
    found = true;
    console.log(`  ${k}: ${names.map((n) => `${n} (hex=${hex(n)})`).join('  |  ')}`);
  }
}
if (!found) console.log('  none');
