/**
 * Traces one catalogue row through a sync decision.
 *
 * Run with: npx tsx scripts/trace-row.ts <slug>
 */
import { PrismaClient } from '@prisma/client';
import { discoverModels } from '../src/lib/gateway/catalog';
import { getEnabledProviders } from '../src/lib/gateway/providers';
import 'dotenv/config';

const prisma = new PrismaClient();

async function main() {
  const slug = process.argv[2];
  if (!slug) {
    console.error('Usage: npx tsx scripts/trace-row.ts <slug>');
    process.exit(1);
  }

  const discovery = await discoverModels();
  const providers = await getEnabledProviders();

  const row = await prisma.gatewayModel.findUnique({
    where: { slug },
    select: { id: true, slug: true, providerId: true, isEnabled: true, upstreamModel: true },
  });

  console.log(`row: ${JSON.stringify(row)}`);
  console.log(`live slugs contains it: ${discovery.models.some((m) => m.slug === slug)}`);

  const discovered = discovery.models.find((m) => m.slug === slug);
  console.log(`discovered entry: ${discovered ? JSON.stringify({ upstream: discovered.upstreamModel, provider: discovered.providerName }) : 'none'}`);

  console.log('\nanswered providers:');
  for (const id of discovery.answeredProviders) {
    const p = providers.find((x) => x.id === id);
    console.log(`  ${id}  ${p ? p.name : '(unknown)'}`);
  }

  console.log('\nfailed providers:');
  for (const id of discovery.failedProviders) {
    const p = providers.find((x) => x.id === id);
    console.log(`  ${id}  ${p ? p.name : '(unknown)'}`);
  }

  console.log(`\nrow providerId is answered: ${discovery.answeredProviders.includes(row?.providerId || '')}`);

  const all = await prisma.provider.findMany({ select: { id: true, name: true, isEnabled: true } });
  console.log('\nall providers:');
  for (const p of all) {
    console.log(`  ${p.id}  ${p.name}  enabled=${p.isEnabled}`);
  }

  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
