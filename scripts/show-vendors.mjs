/**
 * Prints the catalogue grouped by vendor, so the grouping can be eyeballed
 * after the vendor detection changes.
 *
 * Run with: node scripts/show-vendors.mjs
 */
import { PrismaClient } from '@prisma/client';
import 'dotenv/config';

const prisma = new PrismaClient();

const models = await prisma.gatewayModel.findMany({
  where: { isEnabled: true },
  select: { slug: true, displayName: true, vendor: true, group: true, isFree: true },
  orderBy: [{ vendor: 'asc' }, { displayName: 'asc' }],
});

const byVendor = new Map();
for (const model of models) {
  const vendor = model.vendor || 'Unknown';
  if (!byVendor.has(vendor)) byVendor.set(vendor, []);
  byVendor.get(vendor).push(model);
}

console.log(`${models.length} models across ${byVendor.size} vendors\n`);

const sorted = [...byVendor.entries()].sort((a, b) => b[1].length - a[1].length);
for (const [vendor, list] of sorted) {
  const groups = [...new Set(list.map((m) => m.group))].join(', ');
  console.log(`${String(list.length).padStart(3)}  ${vendor.padEnd(22)} ${groups}`);
  for (const model of list.slice(0, 2)) {
    console.log(`       ${model.slug}${model.isFree ? '  (free)' : ''}`);
  }
}

await prisma.$disconnect();
