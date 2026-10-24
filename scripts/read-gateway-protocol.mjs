/**
 * Pulls the gateway protocol details out of the AI SDK's gateway provider.
 *
 * Run with: node scripts/read-gateway-protocol.mjs
 */
import { readFileSync } from 'fs';

const source = readFileSync('g.js', 'utf8');

for (const needle of ['protocol-version', 'ai-model-id', 'speech', 'transcription', '/v4/', '/v3/']) {
  let index = source.indexOf(needle);
  let shown = 0;

  console.log(`\n===== ${needle} =====`);
  while (index !== -1 && shown < 4) {
    const from = Math.max(0, index - 220);
    console.log(`  ...${source.slice(from, index + 260).replace(/\n/g, ' ')}...`);
    console.log('  ---');
    index = source.indexOf(needle, index + needle.length);
    shown += 1;
  }
}
