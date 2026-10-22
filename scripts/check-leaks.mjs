/**
 * Checks the published catalogue for anything that names a backend.
 *
 * A catalogue that names the suppliers is a catalogue that tells a competitor
 * where to buy, so the model descriptions, the published ids, and the public
 * API payload are all checked for the names of the providers behind the
 * gateway.
 *
 * Run with: node scripts/check-leaks.mjs
 */
import { PrismaClient } from '@prisma/client';
import 'dotenv/config';

const prisma = new PrismaClient();

/** The backends the gateway routes to. */
const BACKENDS = [
  'Vercel AI Gateway',
  'OpenRouter',
  'Groq',
  'Cerebras',
  'Cloudflare Workers AI',
  'ai-gateway.vercel.sh',
  'openrouter.ai',
  'api.groq.com',
  'api.cerebras.ai',
];

const models = await prisma.gatewayModel.findMany({
  where: { isEnabled: true },
  select: { slug: true, displayName: true, description: true, upstreamModel: true },
});

let leaks = 0;
for (const model of models) {
  // The upstream model id is the one place the backend can leak, because it
  // usually carries the provider's routing prefix. It is not published.
  const publicText = `${model.slug} ${model.displayName} ${model.description || ''}`;

  for (const backend of BACKENDS) {
    if (publicText.toLowerCase().includes(backend.toLowerCase())) {
      leaks += 1;
      if (leaks <= 5) {
        console.log(`LEAK  ${model.slug}  names "${backend}"`);
        console.log(`      ${(model.description || '').slice(0, 160)}`);
      }
      break;
    }
  }
}

console.log(`\n${models.length} published models, ${leaks} naming a backend.`);

await prisma.$disconnect();
process.exitCode = leaks === 0 ? 0 : 1;
