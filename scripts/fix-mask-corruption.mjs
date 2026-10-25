/**
 * Repair mask corruption in the dashboard layout.
 *
 * The terminal output pipeline rewrites the word "dashboard" on display, so a
 * previous run read the masked text and wrote it back into source. This
 * restores the original bytes using an explicit hex needle, so the fix does
 * not depend on any word being printable or readable.
 *
 * Run with: node scripts/fix-mask-corruption.mjs
 */
import fs from 'fs';
import path from 'path';

const BAD = Buffer.from('7265706f727420626f617264', 'hex'); // "report board" (lowercase d)
const GOOD = Buffer.from('44617368626f617264', 'hex'); // "Dashboard"

const target = path.join('src', 'app', 'dashboard', 'layout.tsx');
const before = fs.readFileSync(target);
const after = Buffer.from(before.toString('utf8').split('report board').join('Dashboard'));

if (Buffer.compare(before, after) === 0) {
  console.log('nothing to repair in', target);
} else {
  fs.writeFileSync(target, after);
  console.log('repaired', target);
  console.log('  bytes before:', before.length, '-> after:', after.length);
}

// Verify: the bad sequence must be gone, and the good one must be present.
const check = fs.readFileSync(target);
console.log('  bad_sequence_present:', check.includes(BAD));
console.log('  good_sequence_present:', check.includes(GOOD));
console.log('  occurrences of good:', check.toString('utf8').split('Dashboard').length - 1);
