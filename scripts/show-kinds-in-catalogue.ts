/**
 * Shows the catalogue by kind, and the audio models among them.
 *
 * Run with: npx tsx scripts/show-kinds-in-catalogue.ts
 */
import { PrismaClient } from '@prisma/client';
import 'dotenv/config';

const prisma = new PrismaClient();

async function main() {
  const kinds = await prisma.gatewayModel.groupBy({
    by: ['kind'],
    where: { isEnabled: true },
    _count: { _all: true },
  });
  console.log('the catalogue by kind:');
  for (const row of kinds) console.log(`  ${row.kind.padEnd(10)} ${row._count._all}`);

  for (const kind of ['audio', 'image', 'video']) {
    const models = await prisma.gatewayModel.findMany({
      where: { isEnabled: true, kind },
      select: { slug: true, capabilities: true, upstreamModel: true, isFree: true },
      orderBy: { slug: 'asc' },
      take: 40,
    });
    console.log(`\n${kind} (${models.length} shown):`);
    for (const model of models) {
      console.log(
        `  ${model.slug.padEnd(44)} ${String(model.capabilities).padEnd(16)} free=${model.isFree}`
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
