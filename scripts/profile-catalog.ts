/**
 * Profile the catalogue read to find where the time actually goes.
 *
 * Run with: npx tsx scripts/profile-catalog.ts
 */
import { prisma } from '@/lib/db/prisma';
import { lookupKnownModel, synthesizeModelDescription } from '@/lib/gateway/model-intelligence';

async function time(label: string, fn: () => Promise<unknown>) {
  const start = Date.now();
  const r = await fn();
  console.log(`${label.padEnd(34)} ${String(Date.now() - start).padStart(6)} ms`);
  return r;
}

async function main() {
  const rows = (await time('prisma.gatewayModel.findMany', () =>
    prisma.gatewayModel.findMany({
      where: { isEnabled: true },
      orderBy: [{ sortOrder: 'asc' }, { displayName: 'asc' }],
      include: {
        provider: { select: { name: true, displayName: true, type: true, isEnabled: true } },
      },
    })
  )) as Array<{
    upstreamModel: string;
    slug: string;
    displayName: string;
    vendor: string | null;
    group: string | null;
    kind: string | null;
    contextWindow: number;
    capabilities: string | null;
  }>;
  console.log(`rows: ${rows.length}`);

  await time('lookupKnownModel x N (once each)', async () => {
    for (const r of rows) lookupKnownModel(r.upstreamModel || r.slug);
  });

  await time('synthesizeModelDescription x N', async () => {
    for (const r of rows) {
      synthesizeModelDescription({
        rawId: r.upstreamModel || r.slug,
        displayName: r.displayName,
        vendor: r.vendor || 'Other',
        group: r.group || 'Other',
        kind: r.kind || 'chat',
        contextWindow: r.contextWindow,
        capabilities: (r.capabilities || '').split(',').filter(Boolean),
      });
    }
  });

  await time('lookupKnownModel x N (twice each)', async () => {
    for (const r of rows) {
      lookupKnownModel(r.upstreamModel || r.slug);
      lookupKnownModel(r.upstreamModel || r.slug);
    }
  });

  await time('prisma.gatewayModel.count()', () => prisma.gatewayModel.count());

  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error(e);
  await prisma.$disconnect();
});
