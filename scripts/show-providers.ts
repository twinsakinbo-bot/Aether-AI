/**
 * Reports the provider registry.
 *
 * Run with: npx tsx scripts/show-providers.ts
 */
import { PrismaClient } from '@prisma/client';
import 'dotenv/config';

const prisma = new PrismaClient();

async function main() {
  const providers = await prisma.provider.findMany({
    orderBy: { priority: 'asc' },
    select: {
      id: true,
      name: true,
      displayName: true,
      type: true,
      apiUrl: true,
      model: true,
      priority: true,
      isEnabled: true,
      isSystem: true,
      apiKey: true,
    },
  });

  for (const provider of providers) {
    console.log(`${provider.name} (${provider.displayName})`);
    console.log(`  type:      ${provider.type}`);
    console.log(`  url:       ${provider.apiUrl || '(none)'}`);
    console.log(`  model:     ${provider.model}`);
    console.log(`  priority:  ${provider.priority}`);
    console.log(`  enabled:   ${provider.isEnabled}`);
    console.log(`  system:    ${provider.isSystem}`);
    // The key is never printed, not even a prefix. A terminal history is a
    // place a secret ends up.
    console.log(`  key:       ${provider.apiKey ? 'set' : 'MISSING'}`);
    console.log('');
  }

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
