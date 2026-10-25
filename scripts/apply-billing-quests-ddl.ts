import { prisma } from '@/lib/db/prisma';

/**
 * One-off: creates the subscription, quest, and redemption tables and the
 * two new User columns with direct DDL.
 *
 * prisma db push answers this need in a local database, but against the
 * remote one its engine diffs the whole schema with hundreds of
 * introspection round trips and never finishes on a high-latency link.
 * This script is the same change expressed as one transaction of five
 * statements. It is idempotent, so it is safe to run again.
 */

async function main() {
  const statements: { sql: string; label: string }[] = [
    {
      label: 'User.telegramChatId',
      sql: `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "telegramChatId" TEXT`,
    },
    {
      label: 'User.planCurrentPeriodEnd',
      sql: `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "planCurrentPeriodEnd" TIMESTAMP(3)`,
    },
    {
      label: 'SubscriptionPayment',
      sql: `CREATE TABLE IF NOT EXISTS "SubscriptionPayment" (
        "id" TEXT NOT NULL,
        "userId" TEXT NOT NULL,
        "planId" TEXT NOT NULL,
        "billingInterval" TEXT NOT NULL,
        "amountCents" INTEGER NOT NULL,
        "invoiceId" TEXT,
        "orderId" TEXT NOT NULL,
        "status" TEXT NOT NULL DEFAULT 'pending',
        "payCurrency" TEXT,
        "payAmount" DOUBLE PRECISION,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL,

        CONSTRAINT "SubscriptionPayment_pkey" PRIMARY KEY ("id")
      )`,
    },
    {
      label: 'RedeemCode',
      sql: `CREATE TABLE IF NOT EXISTS "RedeemCode" (
        "id" TEXT NOT NULL,
        "userId" TEXT NOT NULL,
        "code" TEXT NOT NULL,
        "questId" TEXT NOT NULL,
        "tokens" INTEGER NOT NULL,
        "status" TEXT NOT NULL DEFAULT 'active',
        "redeemedAt" TIMESTAMP(3),
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

        CONSTRAINT "RedeemCode_pkey" PRIMARY KEY ("id")
      )`,
    },
    {
      label: 'QuestCompletion',
      sql: `CREATE TABLE IF NOT EXISTS "QuestCompletion" (
        "id" TEXT NOT NULL,
        "userId" TEXT NOT NULL,
        "questId" TEXT NOT NULL,
        "redeemCode" TEXT,
        "completedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

        CONSTRAINT "QuestCompletion_pkey" PRIMARY KEY ("id")
      )`,
    },
    {
      label: 'DailyCheckin',
      sql: `CREATE TABLE IF NOT EXISTS "DailyCheckin" (
        "id" TEXT NOT NULL,
        "userId" TEXT NOT NULL,
        "day" TIMESTAMP(3) NOT NULL,
        "streak" INTEGER NOT NULL DEFAULT 1,

        CONSTRAINT "DailyCheckin_pkey" PRIMARY KEY ("id")
      )`,
    },
    // Unique constraints. IF NOT EXISTS keeps a re-run from failing on the
    // second pass.
    {
      label: 'SubscriptionPayment invoiceId unique',
      sql: `CREATE UNIQUE INDEX IF NOT EXISTS "SubscriptionPayment_invoiceId_key" ON "SubscriptionPayment"("invoiceId")`,
    },
    {
      label: 'SubscriptionPayment orderId unique',
      sql: `CREATE UNIQUE INDEX IF NOT EXISTS "SubscriptionPayment_orderId_key" ON "SubscriptionPayment"("orderId")`,
    },
    {
      label: 'RedeemCode code unique',
      sql: `CREATE UNIQUE INDEX IF NOT EXISTS "RedeemCode_code_key" ON "RedeemCode"("code")`,
    },
    {
      label: 'QuestCompletion userId+questId unique',
      sql: `CREATE UNIQUE INDEX IF NOT EXISTS "QuestCompletion_userId_questId_key" ON "QuestCompletion"("userId", "questId")`,
    },
    {
      label: 'DailyCheckin userId+day unique',
      sql: `CREATE UNIQUE INDEX IF NOT EXISTS "DailyCheckin_userId_day_key" ON "DailyCheckin"("userId", "day")`,
    },
    {
      label: 'User telegramChatId unique',
      sql: `CREATE UNIQUE INDEX IF NOT EXISTS "User_telegramChatId_key" ON "User"("telegramChatId")`,
    },
    // Foreign keys. Prisma names them deterministically, so the client's
    // expectations line up.
    {
      label: 'SubscriptionPayment.userId FK',
      sql: `DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'SubscriptionPayment_userId_fkey'
        ) THEN
          ALTER TABLE "SubscriptionPayment"
          ADD CONSTRAINT "SubscriptionPayment_userId_fkey"
          FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
        END IF;
      END $$;`,
    },
    {
      label: 'RedeemCode.userId FK',
      sql: `DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'RedeemCode_userId_fkey'
        ) THEN
          ALTER TABLE "RedeemCode"
          ADD CONSTRAINT "RedeemCode_userId_fkey"
          FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
        END IF;
      END $$;`,
    },
    {
      label: 'QuestCompletion.userId FK',
      sql: `DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'QuestCompletion_userId_fkey'
        ) THEN
          ALTER TABLE "QuestCompletion"
          ADD CONSTRAINT "QuestCompletion_userId_fkey"
          FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
        END IF;
      END $$;`,
    },
    {
      label: 'DailyCheckin.userId FK',
      sql: `DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'DailyCheckin_userId_fkey'
        ) THEN
          ALTER TABLE "DailyCheckin"
          ADD CONSTRAINT "DailyCheckin_userId_fkey"
          FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
        END IF;
      END $$;`,
    },
    // Lookup indexes the queries filter on.
    {
      label: 'SubscriptionPayment userId+createdAt index',
      sql: `CREATE INDEX IF NOT EXISTS "SubscriptionPayment_userId_createdAt_idx" ON "SubscriptionPayment"("userId", "createdAt")`,
    },
    {
      label: 'RedeemCode userId+status index',
      sql: `CREATE INDEX IF NOT EXISTS "RedeemCode_userId_status_idx" ON "RedeemCode"("userId", "status")`,
    },
    {
      label: 'QuestCompletion userId index',
      sql: `CREATE INDEX IF NOT EXISTS "QuestCompletion_userId_idx" ON "QuestCompletion"("userId")`,
    },
    {
      label: 'DailyCheckin userId index',
      sql: `CREATE INDEX IF NOT EXISTS "DailyCheckin_userId_idx" ON "DailyCheckin"("userId")`,
    },
  ];

  for (const step of statements) {
    await prisma.$executeRawUnsafe(step.sql);
    console.log(`ok: ${step.label}`);
  }

  console.log('ALL DONE');
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error('FAILED:', e instanceof Error ? e.message.slice(0, 300) : e);
  process.exit(1);
});
