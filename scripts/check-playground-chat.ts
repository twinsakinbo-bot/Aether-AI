/**
 * Drives the playground as a signed-in user would.
 *
 * It mints a session token the way the auth server does, then starts a
 * conversation, sends a prompt, and reads the conversation back. That proves
 * the whole loop: the message is stored, the answer is stored with it, and
 * the history comes back.
 *
 * Run with: npx tsx scripts/check-playground-chat.ts
 */
import { createHmac } from 'crypto';
import { PrismaClient } from '@prisma/client';
import 'dotenv/config';

const prisma = new PrismaClient();
const site = process.env.SITE_URL || 'http://localhost:3000';

/** Mints a token the way the auth server does, with the shared secret. */
function mintToken(userId: string, email: string): string {
  const secret = process.env.SUPABASE_JWT_SECRET?.trim();
  if (!secret) {
    throw new Error('SUPABASE_JWT_SECRET is not set.');
  }

  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(
    JSON.stringify({
      sub: userId,
      email,
      role: 'authenticated',
      aud: 'authenticated',
      exp: Math.floor(Date.now() / 1000) + 3600,
    })
  ).toString('base64url');

  const signature = createHmac('sha256', secret)
    .update(`${header}.${body}`)
    .digest('base64url');

  return `${header}.${body}.${signature}`;
}

async function main() {
  const user = await prisma.user.findFirst({
    where: { role: 'ADMIN' },
    select: { id: true, email: true, plan: true },
  });
  if (!user) {
    console.error('No admin account to drive the playground with.');
    process.exit(1);
  }

  const token = mintToken(user.id, user.email || 'admin@example.com');
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };

  console.log(`account: ${user.email} (${user.plan})`);

  // 1. A preset to start from.
  const presetRes = await fetch(`${site}/api/playground/presets`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      name: 'Check script',
      description: 'A preset written by the check script',
      systemPrompt: 'Answer in one short sentence.',
    }),
  });
  const presetBody = await presetRes.json();
  const preset = presetBody?.data?.preset;
  console.log(`\npreset: ${presetRes.status} ${preset?.name ?? '(none)'}`);

  // 2. A conversation.
  const convoRes = await fetch(`${site}/api/playground/conversations`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ model: 'auto', presetId: preset?.id }),
  });
  const convoBody = await convoRes.json();
  const conversationId = convoBody?.data?.conversation?.id;
  console.log(`conversation: ${convoRes.status} ${conversationId ?? '(none)'}`);

  // 3. A prompt, streamed.
  const chatRes = await fetch(`${site}/api/playground`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: 'auto',
      conversationId,
      systemPrompt: 'Answer in one short sentence.',
      presetId: preset?.id,
      messages: [{ role: 'user', content: 'What is a rate limiter?' }],
      maxTokens: 64,
    }),
  });

  let answer = '';
  let reportedConversation = conversationId;
  if (chatRes.body) {
    const reader = chatRes.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data: ')) continue;
        try {
          const event = JSON.parse(trimmed.slice(6));
          if (event.type === 'text') answer += event.content || '';
          if (event.conversationId) reportedConversation = event.conversationId;
          if (event.type === 'error') console.log(`error: ${event.error}`);
        } catch {
          // A partial line.
        }
      }
    }
  }
  console.log(`\nprompt: ${chatRes.status}`);
  console.log(`answer: ${answer.slice(0, 160).replace(/\n/g, ' ')}`);

  // 4. Read the conversation back.
  const readRes = await fetch(`${site}/api/playground/conversations/${reportedConversation}`, {
    headers,
  });
  const readBody = await readRes.json();
  const messages = readBody?.data?.messages ?? [];
  console.log(`\nhistory: ${readRes.status}, ${messages.length} message(s)`);
  for (const message of messages) {
    console.log(
      `  ${message.role.padEnd(9)} ${String(message.totalTokens).padStart(6)} tokens  ${message.content
        .slice(0, 70)
        .replace(/\n/g, ' ')}`
    );
  }

  // 5. The list of conversations.
  const listRes = await fetch(`${site}/api/playground/conversations`, { headers });
  const listBody = await listRes.json();
  const conversations = listBody?.data?.conversations ?? [];
  console.log(`\nconversations: ${listRes.status}, ${conversations.length}`);
  for (const conversation of conversations.slice(0, 5)) {
    console.log(`  ${conversation.title} (${conversation.messageCount} messages)`);
  }

  // 6. Clean up.
  await fetch(`${site}/api/playground/conversations/${reportedConversation}`, {
    method: 'DELETE',
    headers,
  });
  if (preset?.id) {
    await fetch(`${site}/api/playground/presets?id=${encodeURIComponent(preset.id)}`, {
      method: 'DELETE',
      headers,
    });
  }
  console.log('\ncleaned up.');

  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
