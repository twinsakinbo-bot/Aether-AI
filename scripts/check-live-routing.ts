/**
 * Sends requests through the live gateway and reports which provider served
 * each one.
 *
 * The public response does not say, and must not say, so the provider is read
 * from the request log the gateway wrote.
 *
 * Run with: npx tsx scripts/check-live-routing.ts <slug> [slug...]
 */
import { PrismaClient } from '@prisma/client';
import { createApiKey, revokeApiKey } from '../src/lib/gateway/keys';
import 'dotenv/config';

const prisma = new PrismaClient();
const site = process.env.SITE_URL || 'https://obasi-ai.vercel.app';

async function main() {
  const slugs = process.argv.slice(2);
  if (slugs.length === 0) {
    console.error('Usage: npx tsx scripts/check-live-routing.ts <slug> [slug...]');
    process.exit(1);
  }

  const user = await prisma.user.findFirst({ select: { id: true, email: true, plan: true } });
  if (!user) {
    console.error('No user.');
    process.exit(1);
  }

  const created = await createApiKey(user.id, 'live routing check');
  const H = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${created.plaintext}`,
  };

  try {
    for (const slug of slugs) {
      const started = Date.now();
      const res = await fetch(`${site}/api/v1/chat/completions`, {
        method: 'POST',
        headers: H,
        body: JSON.stringify({
          model: slug,
          messages: [{ role: 'user', content: 'Reply with exactly: ok' }],
          max_tokens: 32,
        }),
      });
      const body = await res.json().catch(() => ({}));
      const elapsed = Date.now() - started;

      const logged = await prisma.gatewayRequest.findFirst({
        where: { apiKeyId: created.id, modelSlug: slug },
        orderBy: { createdAt: 'desc' },
        select: { provider: true, status: true, latencyMs: true, totalTokens: true },
      });

      console.log(`\n${slug}`);
      console.log(`  http:    ${res.status}  (${elapsed}ms)`);
      console.log(`  served:  ${logged?.provider ?? 'unknown'}  status=${logged?.status}`);
      console.log(`  latency: ${logged?.latencyMs ?? '-'}ms  tokens=${logged?.totalTokens ?? '-'}`);
      if (body.error) {
        console.log(`  error:   ${JSON.stringify(body.error).slice(0, 220)}`);
      } else {
        console.log(`  reply:   ${String(body.choices?.[0]?.message?.content ?? '').slice(0, 80)}`);
      }
    }
  } finally {
    await revokeApiKey(user.id, created.id);
    await prisma.$disconnect();
  }
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
