/**
 * Sends a real chat completion through one provider's models.
 *
 * It proves the provider actually serves the models the catalogue attributes
 * to it, which is the thing a catalogue entry claims but cannot show.
 *
 * Run with: npx tsx scripts/probe-route.ts <providerName> [modelSlug]
 */
import { PrismaClient } from '@prisma/client';
import { resolveModel, routeGenerate } from '../src/lib/gateway/router';
import 'dotenv/config';

const prisma = new PrismaClient();

async function main() {
  const providerName = process.argv[2];
  if (!providerName) {
    console.error('Usage: npx tsx scripts/probe-route.ts <providerName> [modelSlug]');
    process.exit(1);
  }

  const provider = await prisma.provider.findUnique({ where: { name: providerName } });
  if (!provider) {
    console.error(`No provider named ${providerName}.`);
    process.exit(1);
  }

  let slug = process.argv[3];
  if (!slug) {
    const model = await prisma.gatewayModel.findFirst({
      where: { providerId: provider.id, isEnabled: true },
      orderBy: { slug: 'asc' },
      select: { slug: true, upstreamModel: true },
    });
    if (!model) {
      console.error(`${providerName} serves no models right now.`);
      process.exit(1);
    }
    slug = model.slug;
    console.log(`using model: ${slug} -> ${model.upstreamModel}`);
  }

  const resolved = await resolveModel(slug);
  if (!resolved) {
    console.error(`Model ${slug} is not in the catalogue.`);
    process.exit(1);
  }

  console.log(`catalogue says: provider=${resolved.providerName} upstream=${resolved.upstreamModel}`);

  const outcome = await routeGenerate(resolved, [
    { role: 'user', content: 'Reply with exactly: xkiro route works' },
  ], { maxTokens: 40 });

  console.log(`served by:     ${outcome.provider}`);
  console.log(`upstream:      ${outcome.model}`);
  console.log(`substitute:    ${outcome.substitute}`);
  console.log(`reply:         ${outcome.response.content?.slice(0, 120)}`);
  console.log(`usage:         ${JSON.stringify(outcome.response.usage)}`);

  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
