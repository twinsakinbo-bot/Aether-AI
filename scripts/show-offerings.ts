/**
 * Shows the providers that serve a published model.
 *
 * Run with: npx tsx scripts/show-offerings.ts [slug]
 */
import { PrismaClient } from '@prisma/client';
import 'dotenv/config';

const prisma = new PrismaClient();

async function main() {
  const slug = process.argv[2];

  const total = await prisma.gatewayOffering.count();
  const live = await prisma.gatewayOffering.count({ where: { isLive: true } });
  const models = await prisma.gatewayOffering.count({ where: { isPrimary: true } });
  console.log(`${total} offerings, ${live} live, ${models} primary`);

  const where = slug ? { model: { slug } } : {};
  const rows = await prisma.gatewayOffering.findMany({
    where,
    include: {
      provider: { select: { name: true } },
      model: { select: { slug: true, isEnabled: true } },
    },
    orderBy: [{ model: { slug: 'asc' } }, { isPrimary: 'desc' }],
    take: slug ? 20 : 25,
  });

  console.log('');
  for (const row of rows) {
    console.log(
      `  ${row.model.slug}\n    ${row.provider.name.padEnd(12)} ${row.upstreamModel}  primary=${row.isPrimary} live=${row.isLive}  modelEnabled=${row.model.isEnabled}`
    );
  }

  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
