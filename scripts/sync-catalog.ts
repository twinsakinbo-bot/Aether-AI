/**
 * Rebuilds the model catalogue from the live provider catalogues.
 *
 * The admin dashboard has a button that does the same thing, but this script
 * is the one to reach for from a terminal or a cron job. It shares the code
 * with the dashboard so the two can never disagree about how a model is
 * normalised, priced, or deduplicated.
 *
 * Run with: npm run catalog:sync
 */
import { syncCatalog } from '../src/lib/gateway/catalog';
import { prisma } from '../src/lib/db/prisma';

async function main() {
  console.log('Pulling the live catalogue from every enabled provider...');

  const result = await syncCatalog();

  console.log(
    `  ${result.added} added, ${result.updated} updated, ${result.disabled} disabled.`
  );

  const total = await prisma.gatewayModel.count();
  const enabled = await prisma.gatewayModel.count({ where: { isEnabled: true } });
  const free = await prisma.gatewayModel.count({ where: { isEnabled: true, isFree: true } });

  console.log(`  ${enabled} published (${free} free), ${total} including disabled.`);
}

main()
  .catch((err) => {
    console.error('Catalogue sync failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
