/**
 * Shows the request body the gateway sends upstream for a model.
 *
 * Run with: npx tsx scripts/probe-body.ts <slug>
 */
import { PrismaClient } from '@prisma/client';
import { resolveModel, routeGenerate } from '../src/lib/gateway/router';
import 'dotenv/config';

const prisma = new PrismaClient();

async function main() {
  const slug = process.argv[2];
  if (!slug) {
    console.error('Usage: npx tsx scripts/probe-body.ts <slug>');
    process.exit(1);
  }

  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: any, init: any) => {
    const url = String(input?.url || input);
    if (url.includes('/chat/completions')) {
      let body: any = {};
      try {
        body = JSON.parse(init?.body || '{}');
      } catch {
        body = { raw: init?.body };
      }
      console.log(`  -> ${url}`);
      console.log(`     model: ${body.model}`);
      console.log(`     max_tokens: ${body.max_tokens}`);
    }
    return realFetch(input, init);
  }) as typeof fetch;

  const resolved = await resolveModel(slug);
  if (!resolved) {
    console.error(`Model ${slug} is not resolvable.`);
    process.exit(1);
  }

  console.log(`resolved ${slug}`);
  console.log(`  provider:   ${resolved.providerName}`);
  console.log(`  upstream:   ${resolved.upstreamModel}`);
  console.log('request:');

  try {
    const outcome = await routeGenerate(resolved, [
      { role: 'user', content: 'Reply with exactly: ok' },
    ], { maxTokens: 16 });
    console.log(`served by ${outcome.provider}, substitute=${outcome.substitute}`);
  } catch (err) {
    console.log(`failed: ${(err as Error).message.slice(0, 220)}`);
  }

  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
