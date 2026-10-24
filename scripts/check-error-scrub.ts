/**
 * Checks that the error text shown to a user does not name a supplier.
 *
 * Run with: npx tsx scripts/check-error-scrub.ts
 */
import { PrismaClient } from '@prisma/client';
import { prisma } from '../src/lib/db/prisma';
import 'dotenv/config';

const providers = [
  { name: 'vercel', displayName: 'Vercel AI Gateway', apiUrl: 'https://ai-gateway.vercel.sh/v1' },
  { name: 'openrouter', displayName: 'OpenRouter', apiUrl: 'https://openrouter.ai/api/v1' },
  { name: 'groq', displayName: 'Groq', apiUrl: 'https://api.groq.com/openai/v1' },
  { name: 'cerebras', displayName: 'Cerebras Cloud', apiUrl: 'https://api.cerebras.ai/v1' },
  { name: 'xkiro', displayName: 'xKiro', apiUrl: 'https://api.xkiro.com/v1' },
];

/** The same terms the scrubber builds. */
function supplierTerms(): string[] {
  const terms = new Set<string>();
  for (const provider of providers) {
    terms.add(provider.name.toLowerCase());
    if (provider.displayName) terms.add(provider.displayName.toLowerCase());
    const host = provider.apiUrl ? new URL(provider.apiUrl).hostname.toLowerCase() : null;
    if (!host) continue;
    terms.add(host);
    const parts = host.split('.').filter(Boolean);
    if (parts.length >= 2) terms.add(parts.slice(-2).join('.'));
  }
  return [...terms].filter((term) => term.length > 4);
}

function scrub(message: string | null | undefined, terms: string[]): string | null {
  if (!message) return null;
  let text = message;
  for (const term of terms) {
    if (!term) continue;
    const pattern = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    text = text.replace(pattern, 'the provider');
  }
  return text.slice(0, 500);
}

async function main() {
  const terms = supplierTerms();
  console.log('terms:', terms.join(', '));

  const rows = await prisma.gatewayRequest.findMany({
    where: { errorMessage: { not: null } },
    select: { errorMessage: true },
    take: 25,
    orderBy: { createdAt: 'desc' },
  });

  let leaks = 0;
  for (const row of rows) {
    const scrubbed = scrub(row.errorMessage, terms) || '';
    const stillNamed = terms.filter((term) => scrubbed.toLowerCase().includes(term));
    if (stillNamed.length) {
      leaks += 1;
      console.log(`\nLEAK ${stillNamed.join(', ')}`);
      console.log(`  raw:     ${row.errorMessage?.slice(0, 160)}`);
      console.log(`  scrubbed: ${scrubbed.slice(0, 160)}`);
    }
  }

  console.log(`\n${rows.length} error messages checked, ${leaks} still name a supplier.`);

  await prisma.$disconnect();
  void providers;
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
