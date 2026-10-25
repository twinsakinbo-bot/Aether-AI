/**
 * Move the daily rollup in readStatus into the database.
 *
 * The status page pulled up to 20,000 request rows to count the requests,
 * errors, and tokens per day. The same numbers come back from a grouped
 * query without the rows crossing the wire.
 *
 * Run with: node scripts/refactor-status-rollup.mjs
 */
import fs from 'fs';
import path from 'path';

const target = path.join('src', 'lib', 'gateway', 'status.ts');
let src = fs.readFileSync(target, 'utf8');
const original = src;

const EOL = src.includes('\r\n') ? '\r\n' : '\n';
const nl = (s) => s.split('\n').join(EOL);

// 1. Replace the 20,000-row read with a grouped daily rollup.
const oldRead = nl(`      prisma.gatewayRequest.findMany({
        where: { createdAt: { gte: since } },
        select: { createdAt: true, status: true, latencyMs: true, totalTokens: true },
        take: 20000,
      }),`);

const newRead = nl(`      // The daily rollup is counted by the database. Pulling 20,000 request
      // rows into the process to add them up was the slowest part of this
      // page.
      prisma.$queryRaw<DailyRollupRow[]>`
        + '`'
        + nl(`        SELECT
          to_char(date_trunc('day', "createdAt"), 'YYYY-MM-DD') AS date,
          COUNT(*)::int AS requests,
          COUNT(*) FILTER (WHERE status = 'FAILURE')::int AS errors,
          COALESCE(SUM("totalTokens"), 0)::bigint AS tokens
        FROM "GatewayRequest"
        WHERE "createdAt" >= \${since}
        GROUP BY 1
      `)
        + '`'
        + `,`);

if (!src.includes(oldRead)) {
  console.error('the 20k row read was not found');
  process.exit(1);
}
src = src.replace(oldRead, newRead);

// 2. Name the destructured result and build the buckets from it.
const oldDestructure = `const [modelCounts, recent, last24h, healthResult] = await Promise.all([`;
const newDestructure = `const [modelCounts, dailyRows, last24h, healthResult] = await Promise.all([`;
if (!src.includes(oldDestructure)) {
  console.error('the destructure was not found');
  process.exit(1);
}
src = src.replace(oldDestructure, newDestructure);

// 3. Fill the buckets from the grouped rows instead of from the pulled rows.
const oldLoop = nl(`    for (const row of recent) {
      const key = row.createdAt.toISOString().slice(0, 10);
      const bucket = byDay.get(key);
      if (!bucket) continue;
      bucket.requests += 1;
      bucket.tokens += row.totalTokens;
      if (row.status === 'FAILURE') bucket.errors += 1;
    }`);

const newLoop = nl(`    for (const row of dailyRows) {
      const bucket = byDay.get(row.date);
      if (!bucket) continue;
      bucket.requests = row.requests;
      bucket.errors = row.errors;
      bucket.tokens = row.tokens;
    }`);

if (!src.includes(oldLoop)) {
  console.error('the rollup loop was not found');
  process.exit(1);
}
src = src.replace(oldLoop, newLoop);

// 4. Add the row type next to the other interfaces.
const oldInterface = `export interface HourlyBucket {`;
const newInterface = nl(`/** One row of the daily request rollup, counted by the database. */
type DailyRollupRow = {
  date: string;
  requests: number;
  errors: number;
  tokens: number;
};

export interface HourlyBucket {`);

if (!src.includes(oldInterface)) {
  console.error('the interface anchor was not found');
  process.exit(1);
}
src = src.replace(oldInterface, newInterface);

if (src === original) {
  console.error('nothing changed');
  process.exit(1);
}

fs.writeFileSync(target, src, 'utf8');
console.log('refactored the daily rollup in status.ts');
