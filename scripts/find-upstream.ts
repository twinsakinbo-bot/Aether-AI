/**
 * Shows the models a provider lists that match a term.
 *
 * Run with: npx tsx scripts/find-upstream.ts <providerName> <term>
 */
import { PrismaClient } from '@prisma/client';
import { fetchLiveModels } from '../src/lib/gateway/catalog';
import 'dotenv/config';

const prisma = new PrismaClient();

async function main() {
  const name = process.argv[2];
  const term = (process.argv[3] || '').toLowerCase();
  if (!name) {
    console.error('Usage: npx tsx scripts/find-upstream.ts <providerName> <term>');
    process.exit(1);
  }

  const row = await prisma.provider.findUnique({ where: { name } });
  if (!row) {
    console.error(`No provider named ${name}.`);
    process.exit(1);
  }

  const { models } = await fetchLiveModels(row);
  const hits = models.filter((m) => (m.id || '').toLowerCase().includes(term));

  console.log(`${name}: ${models.length} models, ${hits.length} matching "${term}"\n`);
  for (const m of hits) {
    console.log(`  ${m.id}  owned_by=${m.owned_by ?? '-'}  tier=${m.access_tier ?? '-'}`);
  }

  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
