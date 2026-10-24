/**
 * Shows the catalogue makers that have no logo, and where their models come
 * from.
 *
 * Run with: npx tsx scripts/show-missing-logos.ts
 */
import { PrismaClient } from '@prisma/client';
import { VENDOR_LOGOS } from '../src/lib/gateway/vendor-logos';
import 'dotenv/config';

const prisma = new PrismaClient();

const ALIASES: Record<string, string> = {
  'xai': 'Grok',
  'z.ai': 'Zhipu',
  'deepmind': 'Google',
  'liquid ai': 'Liquid',
  'nous': 'NousResearch',
  'nousresearch': 'NousResearch',
  'ai21': 'Ai21',
  'hugging face': 'HuggingFace',
  'minimax': 'Minimax',
  'stepfun': 'Stepfun',
  'kwaivgi': 'KwaiKAT',
  'alibabacloud': 'Alibaba',
  'moonshotai': 'Moonshot',
  'bytedance': 'ByteDance',
  'tencent': 'Tencent',
  'xiaomi': 'XiaomiMiMo',
  'inclusionai': 'Ollama',
};

const known = new Set(
  Object.keys(VENDOR_LOGOS).map((name) => name.toLowerCase())
);

function hasLogo(vendor: string): boolean {
  if (known.has(vendor.toLowerCase())) return true;
  const alias = ALIASES[vendor.toLowerCase()];
  return !!alias && known.has(alias.toLowerCase());
}

async function main() {
  const rows = await prisma.gatewayModel.findMany({
    where: { isEnabled: true },
    select: {
      vendor: true,
      group: true,
      provider: { select: { name: true } },
    },
  });

  const counts = new Map<string, { total: number; providers: Map<string, number> }>();
  for (const row of rows) {
    const vendor = row.vendor || 'Unknown';
    if (hasLogo(vendor)) continue;
    const entry = counts.get(vendor) || { total: 0, providers: new Map<string, number>() };
    entry.total += 1;
    entry.providers.set(
      row.provider.name,
      (entry.providers.get(row.provider.name) || 0) + 1
    );
    counts.set(vendor, entry);
  }

  console.log(`${rows.length} enabled models, ${counts.size} makers with no logo\n`);
  for (const [vendor, entry] of [...counts.entries()].sort((a, b) => b[1].total - a[1].total)) {
    const from = [...entry.providers.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([name, count]) => `${name}:${count}`)
      .join(' ');
    console.log(`  ${vendor.padEnd(22)} ${String(entry.total).padStart(4)}  ${from}`);
  }

  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
