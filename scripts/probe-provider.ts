/**
 * Tests a provider against the live API and shows what the catalogue would
 * make of it.
 *
 * Run with: npx tsx scripts/probe-provider.ts <providerName>
 */
import { PrismaClient } from '@prisma/client';
import { chatCompletionsUrl, modelsUrl } from '../src/lib/gateway/providers';
import { fetchLiveModels, isChatModel, inputPrice, outputPrice } from '../src/lib/gateway/catalog';
import 'dotenv/config';

const prisma = new PrismaClient();

async function main() {
  const name = process.argv[2];
  if (!name) {
    console.error('Usage: npx tsx scripts/probe-provider.ts <providerName>');
    process.exit(1);
  }

  const row = await prisma.provider.findUnique({ where: { name } });
  if (!row) {
    console.error(`No provider named ${name}.`);
    process.exit(1);
  }

  console.log(`${row.displayName} (${row.name})`);
  console.log(`  stored url:    ${row.apiUrl || '(none)'}`);
  console.log(`  chat endpoint: ${chatCompletionsUrl(row.apiUrl) || '(none)'}`);
  console.log(`  models endpoint: ${modelsUrl(row.apiUrl) || '(none)'}`);
  console.log(`  enabled:      ${row.isEnabled}`);

  const { models } = await fetchLiveModels(row);
  console.log(`\n  models returned: ${models.length}`);

  if (models.length > 0) {
    const sample = models[0];
    console.log(`  sample id:      ${sample.id}`);
    console.log(`  chat model:     ${isChatModel(sample)}`);
    console.log(`  input / M:      ${inputPrice(sample)}`);
    console.log(`  output / M:     ${outputPrice(sample)}`);

    const chat = models.filter(isChatModel).length;
    console.log(`  usable as chat: ${chat} of ${models.length}`);
  }

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
