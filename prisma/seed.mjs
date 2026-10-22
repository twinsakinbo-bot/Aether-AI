/**
 * Seeds the gateway's Provider and Plan tables.
 *
 * Providers are seeded from the environment so a fresh database works before
 * anyone opens the admin dashboard. A provider with no key in the environment
 * is skipped rather than inserted as a dead entry.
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
    description: 'A million tokens a month to start with.',
    monthlyTokens: 1_000_000,
    monthlyRequests: 1_000,
    priceCents: 0,
    features: 'live-catalog,auto-routing,failover',
    sortOrder: 0,
  },
  {
    slug: 'pro',
    name: 'Pro',
    description: 'For people shipping a product on the gateway.',
    monthlyTokens: 10_000_000,
    monthlyRequests: 50_000,
    priceCents: 2000,
    features: 'live-catalog,auto-routing,failover,priority-routing',
    sortOrder: 1,
  },
  {
    slug: 'team',
    name: 'Team',
    description: 'For teams that need shared capacity.',
    monthlyTokens: 50_000_000,
    monthlyRequests: 500_000,
    priceCents: 4000,
    features: 'live-catalog,auto-routing,failover,priority-routing,usage-analytics',
    sortOrder: 2,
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
