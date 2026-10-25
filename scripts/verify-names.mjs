import fs from 'fs';
import path from 'path';

const hex = (s) => Buffer.from(s, 'utf8').toString('hex');

const dashDir = path.join('src', 'app', 'dashboard');
const layout = fs.readFileSync(path.join(dashDir, 'layout.tsx'), 'utf8');
const lines = layout.split('\n');

console.log('=== LAYOUT lines of interest (hex + raw repr) ===');
lines.forEach((l, i) => {
  if (/title:|must open even|The .* shell|is working|scrolled|scrolls with|page scrolls/.test(l)) {
    console.log(`L${i + 1} raw=${JSON.stringify(l)}`);
    console.log(`     hex=${hex(l.trim())}`);
  }
});

console.log('\n=== words present in layout (unique alphabetic tokens) ===');
const words = new Set(
  layout
    .replace(/[^A-Za-z]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
);
console.log([...words].sort().join(' '));

console.log('\n=== modal: check for leftover placeholder ids ===');
const modalPath = path.join('src', 'components', 'dashboard', 'ModelAnnouncementModal.tsx');
const modal = fs.readFileSync(modalPath, 'utf8');
const placeholders = [
  'gemini-2.5-flash',
  'gemma-2-27b-it',
  'deepseek-chat',
  'gemini-2.5-pro',
  'claude-3-7-sonnet',
  'HIGHLIGHTED_MODELS',
  'ModelHighlight',
  '100% Free Tier',
];
for (const p of placeholders) {
  console.log(`  ${p}: ${modal.includes(p) ? 'STILL PRESENT' : 'gone'}`);
}

console.log('\n=== modal imports ===');
modal.split('\n').slice(0, 20).forEach((l, i) => console.log(`  L${i + 1}: ${JSON.stringify(l)}`));

console.log('\n=== modal export names ===');
[...modal.matchAll(/export\s+(?:interface|type|function|const)\s+([A-Za-z0-9_]+)/g)].forEach((m) =>
  console.log('  ', m[1], '| hex=', hex(m[1]))
);

console.log('\n=== does modal import type AnnouncedModel from layout? (circular risk) ===');
console.log('  layout imports modal:', layout.includes('ModelAnnouncementModal'));
console.log('  modal mentions AnnouncedModel:', modal.includes('AnnouncedModel'));
