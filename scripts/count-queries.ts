/**
 * Count the database round trips each public read path makes.
 *
 * Prisma logs one line per query. This wraps the client and counts them, so
 * the cost of a page render is measured in queries rather than guessed at.
 *
 * Run with: npx tsx scripts/count-queries.ts
 */
import { prisma } from '@/lib/db/prisma';

let queries: string[] = [];

const anyPrisma = prisma as unknown as Record<string, unknown>;
const original = anyPrisma._originalClient;

(async () => {
  // Prisma exposes the underlying client through $on('query') on a raw client.
  // The generated client does not forward that, so the counting happens by
  // wrapping the model delegates instead.
  const models = ['gatewayModel', 'gatewayRequest', 'provider', 'plan', 'user', 'apiKey'];
  for (const model of models) {
    const delegate = (prisma as unknown as Record<string, Record<string, unknown>>)[model];
    if (!delegate) continue;
    for (const op of Object.keys(delegate)) {
      if (!['findMany', 'findUnique', 'count', 'aggregate', 'groupBy', 'findFirst'].includes(op)) {
        continue;
      }
      const fn = delegate[op] as (...args: unknown[]) => Promise<unknown>;
      delegate[op] = (...args: unknown[]) => {
        const where = (args[0] as { where?: unknown } | undefined)?.where;
        queries.push(`${model}.${op}${where ? ' (filtered)' : ''}`);
        return fn.apply(delegate, args);
      };
    }
  }

  const { listCatalog } = await import('@/lib/gateway/catalog');
  const { getModelStats } = await import('@/lib/gateway/stats');
  const { getEnabledProviders, listProviders } = await import('@/lib/gateway/providers');
  const { readStatus } = await import('@/lib/gateway/status');

  const run = async (label: string, fn: () => Promise<unknown>) => {
    queries = [];
    const start = Date.now();
    await fn();
    const ms = Date.now() - start;
    console.log(`\n${label}: ${ms} ms, ${queries.length} queries`);
    for (const q of queries) console.log(`   - ${q}`);
  };

  await run('listCatalog', listCatalog);
  await run('getModelStats', getModelStats);
  await run('listProviders', listProviders);
  await run('getEnabledProviders', getEnabledProviders);
  await run('readStatus(7)', () => readStatus(7));

  // The home page: catalogue plus providers.
  await run('home page (catalog + providers)', async () => {
    await Promise.all([listCatalog(), listProviders()]);
  });

  await prisma.$disconnect();
  void original;
})();
