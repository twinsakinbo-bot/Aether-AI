/**
 * Find AI writing tells in the public site copy.
 *
 * The rules come from the humanizer skill (blader/humanizer), which is built
 * on Wikipedia's "Signs of AI writing".
 *
 * Headings are excluded from the one-line-closer rule on purpose: a headline
 * is one line by design. The closer rule is about a short paragraph that
 * repeats the paragraph above it, so it only applies to body prose.
 *
 * Run with: node scripts/scan-ai-tells.mjs
 */
import fs from 'fs';

const PAGES = [
  'src/app/page.tsx',
  'src/app/models/page.tsx',
  'src/app/about/page.tsx',
  'src/app/features/page.tsx',
  'src/app/pricing/page.tsx',
  'src/app/docs/page.tsx',
  'src/app/playground/page.tsx',
  'src/app/compare/page.tsx',
  'src/app/contact/page.tsx',
  'src/app/changelog/page.tsx',
  'src/app/security/page.tsx',
  'src/app/showcase/page.tsx',
  'src/app/rankings/page.tsx',
  'src/app/legal/terms/page.tsx',
  'src/app/legal/privacy/page.tsx',
  'src/app/models/[slug]/page.tsx',
];

/** A tell that stands on its own. */
const STRONG = [
  {
    id: '§1 not-X-but-Y',
    re: /\b(?:is not|isn't|are not|aren't|not just|not only|not merely)\b[^.,;]{2,70}?\b(?:but|rather than)\b/i,
  },
  {
    id: '§3 saying that sounds deep',
    re: /\b(?:at its core|in reality,|what really matters|fundamentally,|the deeper issue|heart of the matter|is the real win|becomes a trap|is not a tool but|currency of|architecture of|landscape of)\b/i,
  },
  {
    id: '§4 staged opener',
    re: /\b(?:let'?s dive in|let'?s explore|let'?s break this down|here'?s what you need to know|now let'?s look at|without further ado|heads up|quick note|here'?s the thing|the thing is,|let'?s be honest|real talk,)\b/i,
  },
  {
    id: '§5 arguing with no one',
    re: /\b(?:this isn'?t mainly about|i'?m not saying|to be clear,|don'?t get me wrong|this is not to say|some might say|a tempting approach would be|one might be tempted to|an obvious approach would be|you might think)\b/i,
  },
  {
    id: '§13 inflated significance',
    re: /\b(?:stands as a testament|pivotal|crucial moment|plays a key role|marking or shaping|underscores its importance|reflects a broader|enduring legacy|setting the stage for|evolving landscape|despite these challenges|continues to thrive|challenges and legacy|future outlook|awards and recognition|the future looks bright|exciting times ahead|exciting times lie ahead)\b/i,
  },
  {
    id: '§14 vague connection',
    re: /\b(?:associated with|in association with|in connection with|is linked to|is tied to)\b/i,
  },
  {
    id: '§15 shallow -ing rider',
    re: /\b(?:highlighting|underscoring|emphasizing|ensuring|reflecting|symbolizing|contributing to|cultivating|fostering|encompassing|showcasing)\b/i,
  },
  {
    id: '§16 sales language',
    re: /\b(?:groundbreaking|renowned|breathtaking|must-visit|rich cultural heritage|nestled in the heart of|vibrant)\b/i,
  },
  {
    id: '§17 borrowed authority',
    re: /\b(?:experts (?:argue|believe|say)|observers have cited|industry reports|some critics|several publications|trade publications|independent coverage)\b/i,
  },
  {
    id: '§18 avoiding is/are/has',
    re: /\b(?:serves as|stands as|functions as|operates as|boasts|maintains)\b/i,
  },
  {
    id: '§22 chatbot residue',
    re: /\b(?:i hope this helps|of course!|certainly!|great question!|you'?re absolutely right|would you like|want me to|should i continue|let me know if)\b/i,
  },
  {
    id: '§23 knowledge disclaimer',
    re: /\b(?:as of (?:my last|january|february|march|april|may|june|july|august|september|october|november|december)|up to my last training update|while specific details are limited|not publicly available|not widely documented|it is believed that)\b/i,
  },
  {
    id: '§25 writing about the document',
    re: /\b(?:was added to replace|is organized by|the table below compares|compiled from|generated from)\b/i,
  },
];

/** A tell that needs company from other tells. */
const WEAK = [
  { id: '§12 AI word', re: /\b(?:actually|additionally|align with|bolstered|crucial|deep dive|delve|enduring|enhance|garner|gated|gating|interplay|intricate|intricacies|landscape|meticulous(?:ly)?|pivotal|quietly|robust|showcase|tapestry|testament|underscore|valuable|vibrant)\b/i },
  { id: '§9 stacked qualifier', re: /\b(?:to be fair|it'?s also possible|could potentially|might arguably|in some cases it may)\b/i },
  { id: '§10 hyphenated pair', re: /\b(?:high-quality|well-known|well-documented|long-term|real-time|client-facing)\b/i },
];

const DASH_RE = /(\u2014|\u2013|\s--\s)/g;

/** JSX text that is body prose, not a heading and not a button label. */
function proseChunks(src) {
  const out = [];
  // Drop heading tags, then take the text that remains.
  const withoutHeadings = src
    .replace(/<h[1-6][^>]*>[\s\S]*?<\/h[1-6]>/gi, ' ')
    .replace(/<button[^>]*>[\s\S]*?<\/button>/gi, ' ')
    .replace(/<span[^>]*>[\s\S]*?<\/span>/gi, ' ');
  for (const m of withoutHeadings.matchAll(/>([^<>{}]{20,600})</g)) {
    const t = m[1].replace(/\s+/g, ' ').trim();
    if (t) out.push(t);
  }
  return out;
}

/** All visible strings, for the dash rule. */
function allText(src) {
  const out = [];
  for (const m of src.matchAll(/>([^<>{}]{4,600})</g)) {
    const t = m[1].replace(/\s+/g, ' ').trim();
    if (t) out.push(t);
  }
  for (const m of src.matchAll(/'([A-Z][^'\n]{12,300})'/g)) {
    out.push(m[1].replace(/\s+/g, ' ').trim());
  }
  return out;
}

function stripCode(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .replace(/\{[^{}]*\}/g, ' ');
}

let nStrong = 0;
let nWeak = 0;
let nDash = 0;

for (const page of PAGES) {
  if (!fs.existsSync(page)) continue;
  const raw = fs.readFileSync(page, 'utf8');
  const body = raw.slice(raw.indexOf('export default'));
  const src = stripCode(body);

  const prose = proseChunks(src);
  const everything = allText(src);

  const strong = [];
  const weak = [];

  for (const chunk of prose) {
    for (const p of STRONG) {
      const m = chunk.match(p.re);
      if (m) strong.push({ id: p.id, match: m[0], text: chunk });
    }
    for (const p of WEAK) {
      const m = chunk.match(p.re);
      if (m) weak.push({ id: p.id, match: m[0], text: chunk });
    }
  }

  const dashLines = [];
  for (const chunk of everything) {
    DASH_RE.lastIndex = 0;
    const dashes = chunk.match(DASH_RE);
    if (dashes) dashLines.push({ count: dashes.length, text: chunk });
  }

  if (!strong.length && !weak.length && !dashLines.length) continue;

  console.log(`\n=== ${page} ===`);
  if (strong.length) {
    console.log(`  STRONG (${strong.length})`);
    for (const h of strong) {
      console.log(`    [${h.id}] "${h.match}"`);
      console.log(`       ${h.text.slice(0, 200)}`);
    }
  }
  if (weak.length) {
    console.log(`  WEAK (${weak.length})`);
    for (const h of weak) {
      console.log(`    [${h.id}] "${h.match}"`);
      console.log(`       ${h.text.slice(0, 180)}`);
    }
  }
  if (dashLines.length) {
    const total = dashLines.reduce((a, d) => a + d.count, 0);
    console.log(`  DASHES (${total})`);
    for (const d of dashLines) {
      console.log(`    ${d.text.slice(0, 200)}`);
    }
  }
  nStrong += strong.length;
  nWeak += weak.length;
  nDash += dashLines.reduce((a, d) => a + d.count, 0);
}

console.log(`\n----------------------------------------`);
console.log(`strong: ${nStrong}  weak: ${nWeak}  dashes: ${nDash}`);
