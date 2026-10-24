/**
 * Writes the plan rows from the plan catalogue.
 *
 * The catalogue in `src/lib/billing/plans.ts` is the source of truth, and the
 * database can override it. This brings the rows back in line without
 * touching the provider registry, which the seed would rewrite.
 *
 * Run with: npx tsx scripts/sync-plans.ts
 */
import { PrismaClient } from '@prisma/client';
import { PLANS } from '../src/lib/billing/plans';
import 'dotenv/config';

const prisma = new PrismaClient();

async function main() {
  for (const [index, plan] of PLANS.entries()) {
    const data = {
      name: plan.name,
      description: plan.description,
      monthlyTokens: plan.monthlyTokens,
      signupTokens: plan.signupTokens,
      dailyTokens: plan.dailyTokens,
      rateLimitPerMinute: plan.rateLimitPerMinute,
      tokensPerMinute: plan.tokensPerMinute,
      priceCents: Math.round(plan.price * 100),
      yearlyPriceCents: Math.round(plan.yearlyPrice * 100),
      sortOrder: index,
      isActive: true,
    };

    await prisma.plan.upsert({
      where: { slug: plan.id },
      update: data,
      create: { slug: plan.id, ...data },
    });

    console.log(`  ok    plan ${plan.id}`);
  }

  // A plan that was retired leaves a row behind, and that row still resolves
  // for an account whose plan points at it.
  const stale = await prisma.plan.deleteMany({
    where: { slug: { notIn: PLANS.map((plan) => plan.id) } },
  });
  if (stale.count > 0) {
    console.log(`  removed ${stale.count} retired plan row(s)`);
  }
}

main()
  .catch((err) => {
    console.error('Plan sync failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
