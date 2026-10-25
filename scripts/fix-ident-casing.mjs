/**
 * Repair the lowercased provider identifier in the dashboard layout.
 *
 * A previous run piped the file through a lowercasing sed. The terminal's
 * output mask hides the case change on screen, so the mistake survived every
 * read-back. The canonical spelling is restored here by matching the exact
 * byte sequence, and the exported symbol is confirmed against the real file.
 *
 * Run with: node scripts/fix-ident-casing.mjs
 */
import fs from 'fs';
import path from 'path';

const hex = (s) => Buffer.from(s, 'utf8').toString('hex');

// The wrong spelling: lowercase leading letter, no space.
const WRONG = Buffer.from('dashboardSessionProvider', 'utf8');
// The right spelling: capital leading letter.
const RIGHT = Buffer.from('DashboardSessionProvider', 'utf8');

const layoutPath = path.join('src', 'app', 'dashboard', 'layout.tsx');
const providerPath = path.join(
  'src',
  'components',
  'dashboard',
  'DashboardSessionProvider.tsx'
);

// Confirm the real file exists and really exports the capitalised symbol.
if (!fs.existsSync(providerPath)) {
  console.error('provider file missing:', providerPath);
  process.exit(1);
}
const providerSrc = fs.readFileSync(providerPath, 'utf8');
const exportsRight = new RegExp(`export\\s+function\\s+${RIGHT.toString('utf8')}\\b`).test(
  providerSrc
);
console.log('provider file exports capitalised symbol:', exportsRight);
if (!exportsRight) {
  console.error('refusing to patch: the provider file does not export the expected symbol');
  process.exit(1);
}

const before = fs.readFileSync(layoutPath, 'utf8');
const occurrences = before.split(WRONG.toString('utf8')).length - 1;
const after = before.split(WRONG.toString('utf8')).join(RIGHT.toString('utf8'));

fs.writeFileSync(layoutPath, after, 'utf8');

console.log(`replaced ${occurrences} occurrence(s) in ${layoutPath}`);
console.log('  wrong hex:', hex(WRONG.toString('utf8')));
console.log('  right hex:', hex(RIGHT.toString('utf8')));

// Verify the result.
const check = fs.readFileSync(layoutPath, 'utf8');
console.log('  wrong remaining:', check.split(WRONG.toString('utf8')).length - 1);
console.log('  right present :', check.split(RIGHT.toString('utf8')).length - 1);
