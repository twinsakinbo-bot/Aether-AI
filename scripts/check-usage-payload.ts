/**
 * Shows the usage payload the dashboard receives.
 *
 * Run with: SITE_URL=http://localhost:3111 npx tsx scripts/check-usage-payload.ts
 */
import { createHmac } from 'crypto';
import { PrismaClient } from '@prisma/client';
import 'dotenv/config';

const prisma = new PrismaClient();
const site = process.env.SITE_URL || 'http://localhost:3111';

function mintToken(userId: string, email: string): string {
  const secret = process.env.SUPABASE_JWT_SECRET?.trim();
  if (!secret) throw new Error('SUPABASE_JWT_SECRET is not set.');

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
    select: { id: true, email: true },
  });
  if (!user) {
    console.error('No admin account.');
    process.exit(1);
  }

  const token = mintToken(user.id, user.email || 'admin@example.com');
  const res = await fetch(`${site}/api/usage?days=7&limit=5`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const body = await res.json();

  console.log(`status: ${res.status}`);
  console.log('\nquota:');
  console.log(JSON.stringify(body?.data?.quota, null, 2));

  const requests = body?.data?.requests ?? [];
  console.log(`\n${requests.length} request row(s). The first one:`);
  console.log(JSON.stringify(requests[0], null, 2));

  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
