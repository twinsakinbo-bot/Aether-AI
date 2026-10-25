/**
 * Report the exact bytes of the provider identifier and path in a file.
 *
 * Two distinct corruptions are in play and they look identical on screen:
 *   1. the masked word pasted back in, which has a space in it;
 *   2. a lowercased identifier, which has no space.
 * The display cannot tell them apart, so this prints hex for every match.
 *
 * Run with: node scripts/inspect-ident.mjs <file>
 */
import fs from 'fs';

const hex = (s) => Buffer.from(s, 'utf8').toString('hex');
const file = process.argv[2];
const src = fs.readFileSync(file, 'utf8');
const lines = src.split('\n');

console.log(`=== ${file} ===`);
lines.forEach((l, i) => {
  if (/SessionProvider|report board/i.test(l)) {
    console.log(`L${i + 1}: ${JSON.stringify(l)}`);
    console.log(`     hex=${hex(l.trim())}`);
  }
});

console.log('\n=== identifier census ===');
const names = [
  'DashboardSessionProvider',
  'dashboardSessionProvider',
  'report boardSessionProvider',
  'useDashboardSession',
  'usedashboardSession',
];
for (const n of names) {
  const count = src.split(n).length - 1;
  if (count) console.log(`  ${JSON.stringify(n)} -> ${count}  (hex ${hex(n)})`);
}
