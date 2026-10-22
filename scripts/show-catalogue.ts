/**
 * Reports the state of the model catalogue.
 *
 * Run with: npx tsx scripts/show-catalogue.ts
 */
import { PrismaClient } from '@prisma/client';
import 'dotenv/config';

const prisma = new PrismaClient();

async function main() {
  const providers = await prisma.provider.findMany({
    orderBy: { priority: 'asc' },
    select: { id: true, name: true, isEnabled: true, priority: true, apiKey: true },
  });

  const byProvider = await prisma.gatewayModel.groupBy({
    by: ['providerId'],
    _count: { _all: true },
  });

  const byProviderEnabled = await prisma.gatewayModel.groupBy({
    by: ['providerId'],
    where: { isEnabled: true },
    _count: { _all: true },
  });

  console.log('Providers:');
  for (const provider of providers) {
    const total = byProvider.find((b) => b.providerId === provider.id)?._count._all ?? 0;
    const enabled = byProviderEnabled.find((b) => b.providerId === provider.id)?._count._all ?? 0;
    console.log(
      `  ${provider.name.padEnd(12)} enabled=${provider.isEnabled} priority=${provider.priority} ` +
        `hasKey=${Boolean(provider.apiKey)} models=${total} (${enabled} enabled)`
    );
  }

  const total = await prisma.gatewayModel.count();
  const enabled = await prisma.gatewayModel.count({ where: { isEnabled: true } });
  const free = await prisma.gatewayModel.count({ where: { isEnabled: true, isFree: true } });

  console.log(`\nCatalogue: ${total} models, ${enabled} enabled, ${free} free`);

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
