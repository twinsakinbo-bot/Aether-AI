/**
 * Finds catalogue rows by slug or upstream id.
 *
 * Run with: npx tsx scripts/find-model.ts <slugOrUpstreamId>
 */
import { PrismaClient } from '@prisma/client';
import 'dotenv/config';

const prisma = new PrismaClient();

async function main() {
  const term = (process.argv[2] || '').trim();
  if (!term) {
    console.error('Usage: npx tsx scripts/find-model.ts <slugOrUpstreamId>');
    process.exit(1);
  }

  const rows = await prisma.gatewayModel.findMany({
    where: {
      OR: [
        { slug: { contains: term, mode: 'insensitive' } },
        { upstreamModel: { contains: term, mode: 'insensitive' } },
      ],
    },
    select: {
      slug: true,
      displayName: true,
      upstreamModel: true,
      isEnabled: true,
      isAutoSelectable: true,
      vendor: true,
      provider: { select: { name: true } },
    },
    orderBy: { slug: 'asc' },
    take: 40,
  });

  console.log(`${rows.length} rows matching "${term}"\n`);
  for (const m of rows) {
    console.log(
      `  ${m.slug}\n    upstream: ${m.upstreamModel}\n    provider: ${m.provider.name}  enabled: ${m.isEnabled}  auto: ${m.isAutoSelectable}  vendor: ${m.vendor}`
    );
  }

  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
