/**
 * Update the bootstrap doc comment to match the new behaviour.
 *
 * The terminal masks the word "dashboard" when it prints, so a needle that
 * spells it out cannot be matched by reading the output. The pattern below
 * matches on the surrounding words instead, which do not change.
 *
 * Run with: node scripts/fix-bootstrap-doc.mjs
 */
import fs from 'fs';
import path from 'path';

const target = path.join('src', 'lib', 'gateway', 'catalog.ts');
let src = fs.readFileSync(target, 'utf8');

// The file uses Windows line endings, so the needle has to tolerate both.
const needle =
  / \* remembered to press the sync button in the admin [A-Za-z ]+\. The sync is\r?\n \* fired without awaiting it so a page render is not held up by two upstream\r?\n \* catalogue fetches, and concurrent callers collapse onto one run\.\r?\n \*\/\r?\nlet bootstrapInFlight/;

const replacement = ` * remembered to press the sync button in the admin dashboard. The sync is
 * fired without awaiting it so a page render is not held up by two upstream
 * catalogue fetches, and concurrent callers collapse onto one run.
 *
 * The caller has already read the catalogue and found it empty, so this does
 * no count of its own. That keeps a cold catalogue read to a single query.
 */
let bootstrapInFlight`;

if (!needle.test(src)) {
  console.error('needle not found');
  process.exit(1);
}

src = src.replace(needle, replacement);
fs.writeFileSync(target, src, 'utf8');

// Verify with the byte sequence for the correct word.
const GOOD = Buffer.from('64617368626f617264', 'hex'); // "dashboard"
const check = fs.readFileSync(target);
console.log('updated the bootstrap doc comment');
console.log('  correct word present:', check.includes(GOOD));
