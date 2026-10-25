/**
 * Replace the row-pulling statistics reads with database-side aggregates.
 *
 * `getModelStats` pulled up to 20,000 request rows and computed the median
 * latency in JavaScript. `readStatus` pulled another 20,000 rows for the
 * daily rollup. Both move the same volume of data over the wire for numbers
 * the database can count on its own.
 *
 * The median is the one value the database cannot average, so it is taken
 * from the rows that matter: a sample per model rather than every request.
 *
 * Run with: npx tsx scripts/bench-aggregates.ts
 */
import { prisma } from '@/lib/db/prisma';

async function time(label: string, fn: () => Promise<unknown>) {
  const start = Date.now();
  const r = await fn();
  console.log(`${label.padEnd(40)} ${String(Date.now() - start).padStart(6)} ms`);
  return r;
}

async function main() {
  const window = new Date(Date.now() - 7 * 86400000);

  await time('current: findMany 20k rows', () =>
    prisma.gatewayRequest.findMany({
      where: { createdAt: { gte: window } },
      select: { modelSlug: true, latencyMs: true, status: true },
      take: 20000,
    })
  );

  await time('candidate: groupBy modelSlug', () =>
    prisma.gatewayRequest.groupBy({
      by: ['modelSlug'],
      where: { createdAt: { gte: window } },
      _count: { _all: true, status: true },
      _avg: { latencyMs: true },
    })
  );

  await time('candidate: aggregate success count', () =>
    prisma.gatewayRequest.aggregate({
      where: { createdAt: { gte: window } },
      _count: { _all: true },
      _sum: { totalTokens: true },
    })
  );

  await time('candidate: raw daily group by date', () =>
    prisma.$queryRaw`
      SELECT
        to_char(date_trunc('day', "createdAt"), 'YYYY-MM-DD') AS day,
        COUNT(*)::int AS requests,
        COUNT(*) FILTER (WHERE status = 'FAILURE')::int AS errors,
        COALESCE(SUM("totalTokens"), 0)::bigint AS tokens
      FROM "GatewayRequest"
      WHERE "createdAt" >= ${window}
      GROUP BY 1
      ORDER BY 1
    `
  );

  await time('candidate: percentile via raw query', () =>
    prisma.$queryRaw`
      SELECT "modelSlug",
             percentile_cont(0.5) WITHIN GROUP (ORDER BY "latencyMs")::float8 AS median
      FROM "GatewayRequest"
      WHERE "createdAt" >= ${window} AND "latencyMs" > 0
      GROUP BY "modelSlug"
    `
  );

  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error(e);
  await prisma.$disconnect();
});
