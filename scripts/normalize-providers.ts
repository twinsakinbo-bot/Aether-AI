/**
 * Normalises the stored provider URLs to their base form.
 *
 * The admin form now takes a base URL, but a row that was written before
 * that stores a full chat completions endpoint. Both work, because the
 * endpoints are built from the base when they are needed, so this is only
 * about the stored value being consistent.
 *
 * Run with: npx tsx scripts/normalize-providers.ts
 */
import { PrismaClient } from '@prisma/client';
import { baseUrlOf } from '../src/lib/gateway/providers';
import 'dotenv/config';

const prisma = new PrismaClient();

async function main() {
  const providers = await prisma.provider.findMany({
    select: { id: true, name: true, apiUrl: true },
  });

  let changed = 0;
  for (const provider of providers) {
    const base = baseUrlOf(provider.apiUrl);
    if (base === provider.apiUrl) continue;

    await prisma.provider.update({
      where: { id: provider.id },
      data: { apiUrl: base },
    });
    console.log(`  ${provider.name}: ${provider.apiUrl} -> ${base}`);
    changed += 1;
  }

  console.log(changed === 0 ? 'Nothing to normalise.' : `${changed} provider(s) normalised.`);
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
