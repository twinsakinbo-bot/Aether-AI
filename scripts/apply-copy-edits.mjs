/**
 * Rewrite the dash-as-connector sentences in the public copy.
 *
 * The humanizer rule (section 8) is that prose does not use an em dash, an en
 * dash, or a spaced double hyphen as a connector. A dash lets the writer skip
 * choosing how two clauses relate, so the sentence gets rewritten around the
 * relation it was hiding.
 *
 * The replacements below are written by hand, one per site, so the meaning
 * survives. Code samples, inline code, and numeric ranges keep their dashes,
 * because there a dash is a range marker and not a connector.
 *
 * Run with: node scripts/apply-copy-edits.mjs
 */
import fs from 'fs';
import path from 'path';

/** Every edit is keyed by file, then by the exact text to replace. */
const EDITS = [
  {
    file: 'src/app/docs/page.tsx',
    from:
      'Aether is a drop-in replacement for both OpenAI and Anthropic SDKs. Swap your base URL and API key \u2014 your existing prompts, tool definitions, and streaming handlers work without changing application logic.',
    to:
      'Aether is a drop-in replacement for both OpenAI and Anthropic SDKs. Swap your base URL and API key. Your existing prompts, tool definitions, and streaming handlers work without changing application logic.',
  },
  {
    file: 'src/app/docs/page.tsx',
    from:
      'and the gateway inspects your payload to select the optimal model automatically \u2014 steering image inputs to vision models, complex analytical prompts to reasoning models, and everyday prompts to low-latency balanced models.',
    to:
      'and the gateway inspects your payload to pick a model for it. Image inputs go to vision models, complex analytical prompts go to reasoning models, and everyday prompts go to low-latency balanced models.',
  },
  {
    file: 'src/app/rankings/page.tsx',
    from:
      'Real production traffic across the Aether gateway \u2014 ranked by monthly token throughput, request volume, and median response speed.',
    to:
      'Real production traffic across the Aether gateway, ranked by monthly token throughput, request volume, and median response speed.',
  },
  {
    file: 'src/app/layout.tsx',
    from: "default: 'Aether \u2014 AI gateway',",
    to: "default: 'Aether, an AI gateway',",
  },
  {
    file: 'src/app/layout.tsx',
    from: "title: 'Aether \u2014 one API for every model',",
    to: "title: 'Aether, one API for every model',",
    all: true,
  },
];

let applied = 0;
let failed = 0;

for (const edit of EDITS) {
  const abs = path.resolve(edit.file);
  if (!fs.existsSync(abs)) {
    console.error(`MISSING FILE: ${edit.file}`);
    failed++;
    continue;
  }
  let src = fs.readFileSync(abs, 'utf8');
  const count = src.split(edit.from).length - 1;

  if (count === 0) {
    console.error(`NO MATCH in ${edit.file}: ${edit.from.slice(0, 60)}...`);
    failed++;
    continue;
  }
  if (!edit.all && count > 1) {
    console.error(`AMBIGUOUS in ${edit.file}: ${count} matches, expected 1`);
    failed++;
    continue;
  }

  src = edit.all ? src.split(edit.from).join(edit.to) : src.replace(edit.from, edit.to);
  fs.writeFileSync(abs, src, 'utf8');
  console.log(`OK ${edit.file}: replaced ${count}`);
  applied++;
}

console.log(`\napplied ${applied}, failed ${failed}`);
if (failed > 0) process.exitCode = 1;
