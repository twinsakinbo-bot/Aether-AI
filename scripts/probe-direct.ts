/**
 * Sends one request straight to a provider, bypassing the gateway.
 *
 * It answers whether the provider can serve a model at all, which is a
 * different question from whether the gateway routes to it correctly.
 *
 * Run with: npx tsx scripts/probe-direct.ts <providerName> <upstreamModel>
 */
import { PrismaClient } from '@prisma/client';
import { chatCompletionsUrl } from '../src/lib/gateway/providers';
import 'dotenv/config';

const prisma = new PrismaClient();

async function main() {
  const name = process.argv[2];
  const upstream = process.argv[3];
  const maxTokens = Number.parseInt(process.argv[4] || '16', 10);
  if (!name || !upstream) {
    console.error('Usage: npx tsx scripts/probe-direct.ts <providerName> <upstreamModel> [maxTokens]');
    process.exit(1);
  }

  const row = await prisma.provider.findUnique({ where: { name } });
  if (!row) {
    console.error(`No provider named ${name}.`);
    process.exit(1);
  }

  console.log(`provider ${name}`);
  console.log(`  row default model: ${row.model}`);
  console.log(`  endpoint:          ${chatCompletionsUrl(row.apiUrl)}`);
  console.log(`  asking for:       ${upstream}`);

  const res = await fetch(chatCompletionsUrl(row.apiUrl)!, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${row.apiKey}`,
    },
    body: JSON.stringify({
      model: upstream,
      messages: [{ role: 'user', content: 'Reply with exactly: ok' }],
      max_tokens: maxTokens,
      temperature: process.env.PROBE_TEMPERATURE ? Number(process.env.PROBE_TEMPERATURE) : undefined,
      stream: false,
    }),
  });

  const text = await res.text();
  console.log(`  status: ${res.status}`);
  console.log(`  body:   ${text.slice(0, 400)}`);

  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
