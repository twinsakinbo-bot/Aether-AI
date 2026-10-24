/**
 * Seeds the gateway's Provider and Plan tables.
 *
 * Providers are seeded from the environment so a fresh database works before
 * anyone opens the admin dashboard. A provider with no key in the environment
 * is skipped rather than inserted as a dead entry.
 *
 * The plan rows carry the same numbers as the plan catalogue in
 * `src/lib/billing/plans.ts`, which is the source of truth. The database can
 * override them, which is how an operator changes an allowance without a
 * redeploy.
 *
 * Run with: npm run db:seed
 */
import { PrismaClient } from '@prisma/client';
import 'dotenv/config';

const prisma = new PrismaClient();

const PROVIDERS = [
  {
    name: 'vercel',
    displayName: 'Vercel AI Gateway',
    type: 'vercel-gateway',
    apiUrl: 'https://ai-gateway.vercel.sh/v1/chat/completions',
    model: process.env.GATEWAY_MODEL || 'inclusionai/ling-3.0-flash-fin',
    envKey: 'AI_GATEWAY_API_KEY',
  },
  {
    name: 'openrouter',
    displayName: 'OpenRouter',
    type: 'openai-compatible',
    apiUrl: 'https://openrouter.ai/api/v1/chat/completions',
    model: process.env.OPENROUTER_MODEL || 'meta-llama/llama-3.3-70b-instruct:free',
    envKey: 'OPENROUTER_API_KEY',
  },
  {
    name: 'groq',
    displayName: 'Groq',
    type: 'openai-compatible',
    apiUrl: 'https://api.groq.com/openai/v1/chat/completions',
    model: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',
    envKey: 'GROQ_API_KEY',
  },
  {
    name: 'cerebras',
    displayName: 'Cerebras Cloud',
    type: 'openai-compatible',
    apiUrl: 'https://api.cerebras.ai/v1/chat/completions',
    model: process.env.CEREBRAS_MODEL || 'llama3.3-70b',
    envKey: 'CEREBRAS_API_KEY',
  },
  {
    name: 'cloudflare',
    displayName: 'Cloudflare Workers AI',
    type: 'openai-compatible',
    apiUrl: 'https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/run',
    model: 'cf/meta/llama-3.3-70b-instruct-sd',
    envKey: 'CLOUDFLARE_API_KEY',
  },
];

const PLANS = [
  {
    slug: 'free',
    name: 'Free',
    description: 'Ten million tokens when you sign up, then a million a day.',
    monthlyTokens: null,
    signupTokens: 10_000_000,
    dailyTokens: 1_000_000,
    rateLimitPerMinute: 15,
    tokensPerMinute: 60_000,
    priceCents: 0,
    yearlyPriceCents: 0,
    sortOrder: 0,
  },
  {
    slug: 'starter',
    name: 'Starter',
    description: 'For a side project or a prototype that runs every day.',
    monthlyTokens: 10_000_000,
    signupTokens: null,
    dailyTokens: 2_000_000,
    rateLimitPerMinute: 30,
    tokensPerMinute: 150_000,
    priceCents: 200,
    yearlyPriceCents: 2000,
    sortOrder: 1,
  },
  {
    slug: 'pro',
    name: 'Pro',
    description: 'For an app that sends LLM calls every day.',
    monthlyTokens: 30_000_000,
    signupTokens: null,
    dailyTokens: 5_000_000,
    rateLimitPerMinute: 60,
    tokensPerMinute: 500_000,
    priceCents: 500,
    yearlyPriceCents: 5000,
    sortOrder: 2,
  },
  {
    slug: 'business',
    name: 'Business',
    description: 'For a product that has outgrown the free allowance.',
    monthlyTokens: 100_000_000,
    signupTokens: null,
    dailyTokens: 20_000_000,
    rateLimitPerMinute: 180,
    tokensPerMinute: 2_000_000,
    priceCents: 1500,
    yearlyPriceCents: 15000,
    sortOrder: 3,
  },
  {
    slug: 'unlimited',
    name: 'Unlimited',
    description: 'No monthly token cap. The rate limits still apply.',
    monthlyTokens: null,
    signupTokens: null,
    dailyTokens: 50_000_000,
    rateLimitPerMinute: 400,
    tokensPerMinute: 5_000_000,
    priceCents: 4900,
    yearlyPriceCents: 49000,
    sortOrder: 4,
  },
];

async function main() {
  let seeded = 0;
  let skipped = 0;

  for (let i = 0; i < PROVIDERS.length; i++) {
    const seed = PROVIDERS[i];
    const apiKey = process.env[seed.envKey]?.trim();

    if (!apiKey) {
      console.log(`  skip  ${seed.name} (no ${seed.envKey})`);
      skipped += 1;
      continue;
    }

    await prisma.provider.upsert({
      where: { name: seed.name },
      update: {
        displayName: seed.displayName,
        type: seed.type,
        apiUrl: seed.apiUrl,
        model: seed.model,
        apiKey,
        isSystem: true,
      },
      create: {
        name: seed.name,
        displayName: seed.displayName,
        type: seed.type,
        apiUrl: seed.apiUrl,
        model: seed.model,
        apiKey,
        priority: i,
        isEnabled: true,
        isSystem: true,
      },
    });

    console.log(`  ok    ${seed.name}`);
    seeded += 1;
  }

  for (const plan of PLANS) {
    await prisma.plan.upsert({
      where: { slug: plan.slug },
      update: plan,
      create: plan,
    });
    console.log(`  ok    plan ${plan.slug}`);
  }

  // Remove plan rows that are no longer in the catalogue.
  //
  // An upsert only touches the slugs it knows about, so a plan that was
  // renamed or retired left a row behind with the old numbers. That row
  // still resolves for an account whose plan points at it, and it shows the
  // wrong allowance.
  const stale = await prisma.plan.deleteMany({
    where: { slug: { notIn: PLANS.map((plan) => plan.slug) } },
  });
  if (stale.count > 0) {
    console.log(`  removed ${stale.count} retired plan row(s)`);
  }

  console.log(`\nSeeded ${seeded} providers (${skipped} skipped) and ${PLANS.length} plans.`);
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
