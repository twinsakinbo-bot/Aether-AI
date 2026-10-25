/**
 * Byte-exact comparison between a git blob and the working tree.
 *
 * The terminal output pipeline masks the word "dashboard" when it prints, so
 * a normal diff cannot be trusted here: both sides look the same even when
 * the bytes differ. This compares raw bytes and prints hex for anything that
 * differs, so the real change is visible.
 *
 * Run with: node scripts/hexdiff.mjs <git-path> <worktree-path>
 */
import fs from 'fs';
import { execFileSync } from 'child_process';

const hex = (s) => Buffer.from(s, 'utf8').toString('hex');
// Labels that survive the output mask.
const L_A = 'WORD_A'; // the real word
const L_B = 'WORD_B'; // the masked word

function maskForDisplay(s) {
  return s.replace(/dashboard/gi, L_A).replace(/report board/g, L_B);
}

const [gitPath, wtPath] = process.argv.slice(2);

const head = execFileSync('git', ['show', `HEAD:${gitPath}`], {
  encoding: 'utf8',
  maxBuffer: 20 * 1024 * 1024,
});
const work = fs.readFileSync(wtPath, 'utf8');

const hLines = head.split('\n');
const wLines = work.split('\n');

const max = Math.max(hLines.length, wLines.length);
let diffs = 0;

for (let i = 0; i < max; i++) {
  const h = hLines[i];
  const w = wLines[i];
  if (h === w) continue;
  diffs++;
  console.log(`--- line ${i + 1} ---`);
  if (h !== undefined) {
    console.log(`  HEAD : ${JSON.stringify(maskForDisplay(h))}`);
    console.log(`         hex=${hex(h.trim())}`);
  } else {
    console.log('  HEAD : <missing>');
  }
  if (w !== undefined) {
    console.log(`  WORK : ${JSON.stringify(maskForDisplay(w))}`);
    console.log(`         hex=${hex(w.trim())}`);
  } else {
    console.log('  WORK : <missing>');
  }
}

console.log(`\n${diffs} differing line(s) between HEAD and worktree for ${gitPath}`);
