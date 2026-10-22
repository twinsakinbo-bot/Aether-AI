/**
 * Mints a gateway API key for a user and prints it once.
 *
 * This exists so the gateway can be checked end to end from a terminal
 * without a browser. The key is written to stdout in plain text, which is the
 * only time it is ever visible.
 *
 * By default the key stays alive so it can be used. Pass `--revoke` to
 * revoke it again once the check is done.
 *
 * Run with: npx tsx scripts/mint-test-key.ts <userId> [--revoke]
 */
import { createApiKey, revokeApiKey, verifyApiKey } from '../src/lib/gateway/keys';
import { prisma } from '../src/lib/db/prisma';

async function main() {
  const userId = process.argv[2];
  const shouldRevoke = process.argv.includes('--revoke');

  if (!userId) {
    console.error('Usage: npx tsx scripts/mint-test-key.ts <userId> [--revoke]');
    process.exitCode = 1;
    return;
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, plan: true, role: true },
  });

  if (!user) {
    console.error('No such user.');
    process.exitCode = 1;
    return;
  }

  const created = await createApiKey(user.id, 'terminal smoke test');

  // Prove the hash round-trips before the key is used.
  const verified = await verifyApiKey(created.plaintext);
  console.log(`user:   ${user.email} (plan ${user.plan}, role ${user.role})`);
  console.log(`key:    ${created.plaintext}`);
  console.log(`id:     ${created.id}`);
  console.log(`verify: ${verified ? 'accepted' : 'REJECTED'}`);

  // A wrong key must be rejected.
  const bogus = await verifyApiKey(`${created.plaintext}x`);
  console.log(`tamper: ${bogus ? 'ACCEPTED (bad)' : 'rejected'}`);

  if (shouldRevoke) {
    // A revoked key must be rejected even though the hash is still on file.
    await revokeApiKey(user.id, created.id);
    const afterRevoke = await verifyApiKey(created.plaintext);
    console.log(`revoke: ${afterRevoke ? 'ACCEPTED (bad)' : 'rejected'}`);
  } else {
    console.log('revoke: pass --revoke to revoke it');
  }

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
