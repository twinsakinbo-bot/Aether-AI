/**
 * Prints the account rows and the plan rows.
 *
 * The dashboard reported the free plan as having no cap, which means a plan
 * row resolved to one with a null allowance. This shows what is actually
 * stored.
 *
 * Run with: npx tsx scripts/show-accounts.ts
 */
import { PrismaClient } from '@prisma/client';
import 'dotenv/config';

const prisma = new PrismaClient();

async function main() {
  const users = await prisma.user.findMany({
    select: { id: true, email: true, plan: true, role: true, name: true },
  });

  console.log('Users:');
  for (const user of users) {
    console.log(
      `  ${user.email ?? '(no email)'}  plan=${user.plan}  role=${user.role}  id=${user.id}`
    );
  }

  const plans = await prisma.plan.findMany({
    orderBy: { sortOrder: 'asc' },
    select: {
      slug: true,
      name: true,
      monthlyTokens: true,
      rateLimitPerMinute: true,
      priceCents: true,
    },
  });

  console.log('\nPlans:');
  for (const plan of plans) {
    console.log(
      `  ${plan.slug.padEnd(12)} ${String(plan.name).padEnd(12)} ` +
        `tokens=${plan.monthlyTokens === null ? 'NULL (unlimited)' : plan.monthlyTokens.toLocaleString().padStart(12)} ` +
        `rate=${plan.rateLimitPerMinute}/min  $${plan.priceCents / 100}`
    );
  }

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
