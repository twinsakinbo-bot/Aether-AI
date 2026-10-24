/**
 * Shows what each provider says about a set of models.
 *
 * Run with: npx tsx scripts/compare-listings.ts <term>
 */
import { PrismaClient } from '@prisma/client';
import { fetchLiveModels } from '../src/lib/gateway/catalog';
import 'dotenv/config';

const prisma = new PrismaClient();

async function main() {
  const term = (process.argv[2] || '').toLowerCase();

  for (const name of ['seekai', 'xkiro', 'vercel']) {
    const row = await prisma.provider.findUnique({ where: { name } });
    if (!row) continue;
    const { models } = await fetchLiveModels(row);

    for (const m of models) {
      if (term && !m.id.toLowerCase().includes(term)) continue;
      console.log(`${name}: ${m.id}`);
      console.log(`   name=${m.display_name ?? '-'}  ctx=${m.context_length ?? '-'}  max=${m.max_output_tokens ?? '-'}`);
      console.log(`   price=${JSON.stringify(m.pricing)}  tier=${m.access_tier ?? '-'}  owned_by=${m.owned_by ?? '-'}`);
    }
  }

  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
