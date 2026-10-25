/**
 * Measure the read paths the public pages depend on.
 *
 * The pages that feel slow are the ones that read the catalogue, the request
 * log, and the provider registry. This measures each one against the real
 * database so the fix is aimed at the query that actually costs, rather than
 * at the one that looks expensive.
 *
 * Run with: npx tsx scripts/bench-reads.ts
 */
import { prisma } from '@/lib/db/prisma';
import { listCatalog } from '@/lib/gateway/catalog';
import { getModelStats } from '@/lib/gateway/stats';
import { listProviders, getEnabledProviders } from '@/lib/gateway/providers';
import { readStatus } from '@/lib/gateway/status';

async function time(label: string, fn: () => Promise<unknown>) {
  const start = Date.now();
  try {
    const result = await fn();
    const ms = Date.now() - start;
    const size = Array.isArray(result)
      ? `${result.length} rows`
      : result instanceof Map
        ? `${result.size} entries`
        : 'ok';
    console.log(`${label.padEnd(26)} ${String(ms).padStart(6)} ms   ${size}`);
    return ms;
  } catch (err) {
    const ms = Date.now() - start;
    console.log(`${label.padEnd(26)} ${String(ms).padStart(6)} ms   ERROR: ${(err as Error).message}`);
    return ms;
  }
}

async function main() {
  console.log('--- first pass (cold) ---');
  const cold = {
    catalog: await time('listCatalog', listCatalog),
    stats: await time('getModelStats', getModelStats),
    providers: await time('listProviders', listProviders),
    enabled: await time('getEnabledProviders', getEnabledProviders),
    status: await time('readStatus(7)', () => readStatus(7)),
  };

  console.log('\n--- second pass (warm, caches hot) ---');
  const warm = {
    catalog: await time('listCatalog', listCatalog),
    stats: await time('getModelStats', getModelStats),
    providers: await time('listProviders', listProviders),
    enabled: await time('getEnabledProviders', getEnabledProviders),
    status: await time('readStatus(7)', () => readStatus(7)),
  };

  console.log('\n--- raw query timings ---');
  await time('raw model.count()', () => prisma.gatewayModel.count());
  await time('raw request.count()', () => prisma.gatewayRequest.count());
  await time(
    'raw request.findMany(7d)',
    () =>
      prisma.gatewayRequest.findMany({
        where: { createdAt: { gte: new Date(Date.now() - 7 * 86400000) } },
        select: { createdAt: true, status: true, latencyMs: true, totalTokens: true },
        take: 20000,
      })
  );
  await time(
    'raw request.findMany(24h)',
    () =>
      prisma.gatewayRequest.findMany({
        where: { createdAt: { gte: new Date(Date.now() - 86400000) } },
        select: {
          id: true,
          status: true,
          latencyMs: true,
          endpoint: true,
          provider: true,
          fallbackTriggered: true,
          totalTokens: true,
          createdAt: true,
        },
        take: 5000,
      })
  );

  console.log('\n--- row counts ---');
  const models = await prisma.gatewayModel.count();
  const requests = await prisma.gatewayRequest.count();
  const providers = await prisma.provider.count();
  console.log(`models=${models} requests=${requests} providers=${providers}`);

  console.log('\n--- summary ---');
  console.log(`cold total: ${Object.values(cold).reduce((a, b) => a + b, 0)} ms`);
  console.log(`warm total: ${Object.values(warm).reduce((a, b) => a + b, 0)} ms`);

  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
