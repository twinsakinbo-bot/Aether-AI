/**
 * Sends a real request through every enabled model and records which
 * provider served it.
 *
 * It answers the question the totals cannot: is the traffic actually going
 * where the catalogue says it should, or is one provider carrying everything
 * while the others fail over on every request.
 *
 * Run with: npx tsx scripts/probe-routing.ts [sampleSize]
 */
import { PrismaClient } from '@prisma/client';
import { resolveModel, routeGenerate } from '../src/lib/gateway/router';
import 'dotenv/config';

const prisma = new PrismaClient();

async function main() {
  const sampleSize = Number.parseInt(process.argv[2] || '25', 10);

  const models = await prisma.gatewayModel.findMany({
    where: { isEnabled: true },
    orderBy: { slug: 'asc' },
    select: {
      slug: true,
      upstreamModel: true,
      provider: { select: { name: true } },
    },
  });

  console.log(`${models.length} enabled models, testing ${Math.min(sampleSize, models.length)}\n`);

  const tally = new Map<string, number>();
  const failures: string[] = [];
  const substitutes: string[] = [];

  for (const row of models.slice(0, sampleSize)) {
    const resolved = await resolveModel(row.slug);
    if (!resolved) {
      failures.push(`${row.slug}: not resolvable`);
      continue;
    }

    try {
      const outcome = await routeGenerate(resolved, [
        { role: 'user', content: 'Reply with exactly: ok' },
      ], { maxTokens: 32 });

      const key = outcome.substitute
        ? `${outcome.provider} (substitute for ${row.provider.name})`
        : outcome.provider;
      tally.set(key, (tally.get(key) || 0) + 1);

      if (outcome.substitute) {
        substitutes.push(`${row.slug}: catalogue says ${row.provider.name}, served by ${outcome.provider}`);
      }
      if (!outcome.response.content?.trim()) {
        failures.push(`${row.slug}: empty reply from ${outcome.provider}`);
      }
    } catch (err) {
      failures.push(`${row.slug}: ${(err as Error).message.slice(0, 140)}`);
    }
  }

  console.log('served by:');
  for (const [key, count] of [...tally.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`  ${key}: ${count}`);
  }

  if (substitutes.length) {
    console.log('\nfell over to a substitute:');
    for (const s of substitutes) console.log(`  ${s}`);
  }

  if (failures.length) {
    console.log('\nfailures:');
    for (const f of failures) console.log(`  ${f}`);
  } else {
    console.log('\nno failures.');
  }

  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
