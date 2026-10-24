/**
 * Lists the enabled catalogue rows whose upstream model is not a chat model.
 *
 * A row like this can still be picked as a substitute, and a substitute that
 * cannot answer a chat request turns a working request into a failure.
 *
 * Run with: npx tsx scripts/show-non-chat.ts
 */
import { PrismaClient } from '@prisma/client';
import { discoverModels } from '../src/lib/gateway/catalog';
import 'dotenv/config';

const prisma = new PrismaClient();

async function main() {
  const discovery = await discoverModels();

  const discovered = new Map(discovery.models.map((m) => [m.slug, m]));
  console.log(`discovered ${discovery.models.length} models`);

  const enabled = await prisma.gatewayModel.findMany({
    where: { isEnabled: true },
    select: { slug: true, upstreamModel: true, tier: true, provider: { select: { name: true } } },
    orderBy: { slug: 'asc' },
  });

  const notDiscovered = enabled.filter((m) => !discovered.has(m.slug));

  console.log(`${enabled.length} enabled rows, ${notDiscovered.length} of them were not discovered\n`);

  const byUpstream = new Map<string, number>();
  for (const m of notDiscovered) {
    byUpstream.set(m.upstreamModel, (byUpstream.get(m.upstreamModel) || 0) + 1);
  }
  for (const [upstream, count] of [...byUpstream.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30)) {
    console.log(`  ${upstream}  (${count})`);
  }

  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
