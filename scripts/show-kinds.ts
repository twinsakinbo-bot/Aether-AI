/**
 * Shows what kinds of model the providers list.
 *
 * The catalogue only publishes the models that can answer a chat completion,
 * so this is where the image, audio and video models are found.
 *
 * Run with: npx tsx scripts/show-kinds.ts
 */
import { PrismaClient } from '@prisma/client';
import { fetchLiveModels } from '../src/lib/gateway/catalog';
import 'dotenv/config';

const prisma = new PrismaClient();

async function main() {
  for (const name of ['vercel', 'xkiro', 'seekai', 'groq', 'cerebras', 'nividia', 'emtf']) {
    const provider = await prisma.provider.findUnique({ where: { name } });
    if (!provider) continue;

    const { models, reached } = await fetchLiveModels(provider);
    if (!reached) {
      console.log(`\n${name}: could not be reached`);
      continue;
    }

    const kinds = new Map<string, string[]>();
    for (const model of models) {
      const kind =
        model.modality ||
        model.type ||
        (model.architecture?.modality ? 'architecture' : '') ||
        (model.modalities?.output?.join('+') ?? 'unknown');
      const list = kinds.get(kind) || [];
      list.push(model.id);
      kinds.set(kind, list);
    }

    console.log(`\n${name}: ${models.length} models`);
    for (const [kind, ids] of [...kinds.entries()].sort((a, b) => b[1].length - a[1].length)) {
      console.log(`  ${kind.padEnd(22)} ${ids.length}`);
      if (kind !== 'language' && kind !== 'model') {
        for (const id of ids.slice(0, 6)) console.log(`      ${id}`);
      }
    }
  }

  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
