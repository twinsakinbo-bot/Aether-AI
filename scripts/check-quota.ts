/**
 * Shows the quota the gateway reports for an account.
 *
 * Run with: npx tsx scripts/check-quota.ts
 */
import { PrismaClient } from '@prisma/client';
import { createApiKey, revokeApiKey } from '../src/lib/gateway/keys';
import { getQuota } from '../src/lib/gateway/usage';
import 'dotenv/config';

const prisma = new PrismaClient();
const site = process.env.SITE_URL || 'https://obasi-ai.vercel.app';

async function main() {
  const user = await prisma.user.findFirst({ select: { id: true, email: true, plan: true } });
  if (!user) {
    console.error('No user.');
    process.exit(1);
  }

  console.log(`account: ${user.email} (${user.plan})`);

  const quota = await getQuota(user.id, user.plan || 'free');
  console.log('\nlocal quota:');
  console.log(JSON.stringify(quota, null, 2));

  // The free plan's numbers, read against the same account, because that is
  // what a new account would get.
  const free = await getQuota(user.id, 'free');
  console.log('\nthe free plan would read:');
  console.log(
    JSON.stringify(
      {
        monthlyTokens: free.monthlyTokens,
        remainingTokens: free.remainingTokens,
        signupTokens: free.signupTokens,
        remainingSignupTokens: free.remainingSignupTokens,
        dailyTokens: free.dailyTokens,
        remainingDailyTokens: free.remainingDailyTokens,
      },
      null,
      2
    )
  );

  const created = await createApiKey(user.id, 'quota check');
  try {
    const res = await fetch(`${site}/api/usage?days=1&limit=1`, {
      headers: { Authorization: `Bearer ${created.plaintext}` },
    });
    const body = await res.json();
    console.log('\nthe api reports:');
    console.log(JSON.stringify(body?.data?.quota ?? body, null, 2));
  } finally {
    await revokeApiKey(user.id, created.id);
  }

  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
