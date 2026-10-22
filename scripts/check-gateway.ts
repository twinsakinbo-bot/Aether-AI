/**
 * Calls the live gateway with a real key.
 *
 * It proves the whole chain against the running deployment: a key is created
 * in the database, a request goes out, the answer comes back, the tokens are
 * metered, and the key is revoked again.
 *
 * The key is created server side rather than through the dashboard, because
 * the dashboard's key routes need a browser session.
 *
 * Run with: npx tsx scripts/check-gateway.ts
 */
import { PrismaClient } from '@prisma/client';
import { createApiKey, revokeApiKey } from '../src/lib/gateway/keys';
import 'dotenv/config';

const prisma = new PrismaClient();
const site = process.env.SITE_URL || 'https://obasi-ai.vercel.app';

async function main() {
  const user = await prisma.user.findFirst({ select: { id: true, email: true, plan: true } });
  if (!user) {
    console.error('No user.');
    process.exit(1);
  }

  const created = await createApiKey(user.id, 'gateway check');
  console.log(`account: ${user.email} (${user.plan})`);
  console.log(`key:     ${created.keyPrefix}`);

  const H = { 'Content-Type': 'application/json', Authorization: `Bearer ${created.plaintext}` };

  try {
    // An auto-routed request.
    console.log('\nauto routing:');
    const auto = await fetch(`${site}/api/v1/chat/completions`, {
      method: 'POST',
      headers: H,
      body: JSON.stringify({
        model: 'auto',
        messages: [{ role: 'user', content: 'Reply with exactly: gateway live' }],
        max_tokens: 60,
      }),
    });
    const autoBody = await auto.json();
    console.log(`  ${auto.status}  ${autoBody.choices?.[0]?.message?.content?.slice(0, 100)}`);
    console.log(`  usage: ${JSON.stringify(autoBody.usage)}`);
    if (autoBody.error) console.log(`  error: ${JSON.stringify(autoBody.error)}`);

    // A pinned model from the published catalogue.
    const catalogue = await (await fetch(`${site}/api/v1/models`)).json();
    const pinned = catalogue.data?.[0]?.id;
    console.log(`\npinned model (${pinned}):`);
    const fixed = await fetch(`${site}/api/v1/chat/completions`, {
      method: 'POST',
      headers: H,
      body: JSON.stringify({
        model: pinned,
        messages: [{ role: 'user', content: 'Say exactly: pinned works' }],
        max_tokens: 60,
      }),
    });
    const fixedBody = await fixed.json();
    console.log(`  ${fixed.status}  ${fixedBody.choices?.[0]?.message?.content?.slice(0, 100)}`);
    if (fixedBody.error) console.log(`  error: ${JSON.stringify(fixedBody.error)}`);

    // Streaming.
    console.log('\nstreaming:');
    const streamed = await fetch(`${site}/api/v1/chat/completions`, {
      method: 'POST',
      headers: H,
      body: JSON.stringify({
        model: 'auto',
        messages: [{ role: 'user', content: 'Count: one two three' }],
        max_tokens: 40,
        stream: true,
      }),
    });
    const text = await streamed.text();
    const chunks = text.split('\n\n').filter((l) => l.startsWith('data: '));
    const usageChunk = chunks.find((c) => c.includes('"usage"'));
    console.log(`  ${streamed.status}  ${chunks.length} chunks, ends with [DONE]: ${text.includes('[DONE]')}`);
    console.log(`  usage block: ${usageChunk ? usageChunk.slice(0, 160) : 'none'}`);

    // The metering.
    console.log('\nusage recorded:');
    const request = await prisma.gatewayRequest.findFirst({
      where: { apiKeyId: created.id },
      orderBy: { createdAt: 'desc' },
      select: { modelSlug: true, status: true, totalTokens: true, latencyMs: true, provider: true },
    });
    console.log(`  ${JSON.stringify(request)}`);
  } finally {
    await revokeApiKey(user.id, created.id);
    console.log('\nkey revoked.');
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
