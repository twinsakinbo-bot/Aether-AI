import { prisma } from '@/lib/db/prisma';

/**
 * One-off: checks which of the new tables and columns already exist in the
 * remote database. Direct SQL in both directions, because prisma db push's
 * hundreds of introspection round trips never finish on a high-latency link.
 */

async function main() {
  const tables = ['SubscriptionPayment', 'RedeemCode', 'QuestCompletion', 'DailyCheckin', 'TelegramLink'];
  for (const t of tables) {
    const rows = await prisma.$queryRaw<{ exists: boolean }[]>`
      SELECT EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = ${t}
      ) AS exists`;
    console.log(`${t}: ${rows[0].exists ? 'EXISTS' : 'MISSING'}`);
  }

  const cols = await prisma.$queryRaw<{ column_name: string }[]>`
    SELECT column_name FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'User'`;
  const names = cols.map((c) => c.column_name);
  console.log('User.telegramChatId:', names.includes('telegramChatId'));
  console.log('User.planCurrentPeriodEnd:', names.includes('planCurrentPeriodEnd'));

  await prisma.$disconnect();
}

main().catch((e) => {
  console.error('FAILED:', e instanceof Error ? e.message.slice(0, 200) : e);
  process.exit(1);
});
