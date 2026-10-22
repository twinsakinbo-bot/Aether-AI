/**
 * Reports what is actually in the database.
 *
 * The chat product's tables are still there after the product became a
 * gateway, and row-level security was turned on across the board, so both need
 * looking at before anything is changed.
 *
 * Run with: npx tsx scripts/show-database.ts
 */
import { PrismaClient } from '@prisma/client';
import 'dotenv/config';

const prisma = new PrismaClient();

async function main() {
  const tables = await prisma.$queryRawUnsafe<Array<{ table_name: string }>>(
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
     ORDER BY table_name`
  );
  console.log('Tables:');
  for (const t of tables) console.log(`  ${t.table_name}`);

  console.log('\nRow counts:');
  for (const t of tables) {
    try {
      const rows = await prisma.$queryRawUnsafe<Array<{ n: bigint }>>(
        `SELECT COUNT(*)::bigint AS n FROM "${t.table_name}"`
      );
      console.log(`  ${t.table_name.padEnd(18)} ${rows[0]?.n ?? 0}`);
    } catch (err) {
      console.log(`  ${t.table_name.padEnd(18)} ERROR ${(err as Error).message.slice(0, 70)}`);
    }
  }

  console.log('\nRow level security:');
  const rls = await prisma.$queryRawUnsafe<
    Array<{ tablename: string; rowsecurity: boolean }>
  >(
    `SELECT tablename, rowsecurity FROM pg_tables
     WHERE schemaname = 'public' ORDER BY tablename`
  );
  for (const t of rls) {
    console.log(`  ${t.tablename.padEnd(18)} enabled=${t.rowsecurity}`);
  }

  console.log('\nPolicies:');
  const policies = await prisma.$queryRawUnsafe<
    Array<{ tablename: string; policyname: string; cmd: string; roles: string }>
  >(
    `SELECT tablename, policyname, cmd, roles FROM pg_policies
     WHERE schemaname = 'public' ORDER BY tablename, policyname`
  );
  if (policies.length === 0) console.log('  (none)');
  for (const p of policies) {
    console.log(`  ${p.tablename.padEnd(18)} ${p.policyname} (${p.cmd}) for ${p.roles}`);
  }

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
