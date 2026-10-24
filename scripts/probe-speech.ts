/**
 * Finds which speech models work, and whether they need a voice.
 *
 * Run with: npx tsx scripts/probe-speech.ts
 */
import { PrismaClient } from '@prisma/client';
import { chatCompletionsUrl } from '../src/lib/gateway/providers';
import 'dotenv/config';

const prisma = new PrismaClient();

async function main() {
  const provider = await prisma.provider.findUnique({ where: { name: 'vercel' } });
  if (!provider) process.exit(1);

  const origin = (chatCompletionsUrl(provider.apiUrl) || '').replace(/\/v1\/chat\/completions$/, '');

  const headers = (model: string) => ({
    'Content-Type': 'application/json',
    'ai-gateway-protocol-version': '0.0.1',
    'ai-gateway-auth-method': 'bearer',
    'ai-model-id': model,
    'ai-speech-model-specification-version': 'v4',
    Authorization: `Bearer ${provider.apiKey}`,
  });

  const models = await prisma.gatewayModel.findMany({
    where: { isEnabled: true, kind: 'audio', capabilities: 'speech' },
    select: { upstreamModel: true, slug: true },
    orderBy: { slug: 'asc' },
  });

  console.log(`${models.length} speech models in the catalogue\n`);

  for (const model of models) {
    for (const voice of [undefined, 'alloy']) {
      const res = await fetch(`${origin}/v4/ai/speech-model`, {
        method: 'POST',
        headers: headers(model.upstreamModel),
        body: JSON.stringify({
          text: 'Testing the gateway.',
          outputFormat: 'mp3',
          ...(voice ? { voice } : {}),
        }),
      });
      const body = await res.text();
      const ok = res.ok ? `${body.length}b` : body.slice(0, 90).replace(/\n/g, ' ');
      console.log(
        `  ${model.slug.padEnd(36)} voice=${String(voice).padEnd(8)} ${res.status}  ${ok}`
      );
    }
  }

  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
