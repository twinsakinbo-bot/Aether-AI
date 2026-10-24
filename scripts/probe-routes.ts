/**
 * Asks a provider what routes it serves.
 *
 * Run with: npx tsx scripts/probe-routes.ts [providerName]
 */
import { PrismaClient } from '@prisma/client';
import { chatCompletionsUrl } from '../src/lib/gateway/providers';
import 'dotenv/config';

const prisma = new PrismaClient();

async function main() {
  const name = process.argv[2] || 'vercel';
  const provider = await prisma.provider.findUnique({ where: { name } });
  if (!provider) {
    console.error(`No provider named ${name}.`);
    process.exit(1);
  }

  const base = (chatCompletionsUrl(provider.apiUrl) || '').replace(/\/chat\/completions$/, '');
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${provider.apiKey}`,
  };

  // A description of the routes, if the provider publishes one.
  for (const route of ['/openapi.json', '/../openapi.json', '/swagger.json']) {
    const res = await fetch(`${base}${route}`, { headers });
    const text = await res.text();
    console.log(`\n=== ${route}: ${res.status}`);
    if (res.ok) {
      // Pull out anything that looks like a route.
      const paths = Object.keys(
        (JSON.parse(text) as { paths?: Record<string, unknown> }).paths || {}
      );
      console.log(paths.join('\n'));
      return;
    }
    console.log(text.slice(0, 200));
  }

  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
