/**
 * Revokes the keys that the check scripts made.
 *
 * The terminal and browser probes create a key so the gateway can be called
 * end to end. They revoke their own keys, but a probe that failed halfway
 * leaves one behind, and a live key in a database is a liability.
 *
 * Run with: node scripts/cleanup-keys.mjs
 */
import { PrismaClient } from '@prisma/client';
import 'dotenv/config';

const prisma = new PrismaClient();

const PROBE_NAMES = ['terminal smoke test', 'browser probe'];

const revoked = await prisma.apiKey.updateMany({
  where: { name: { in: PROBE_NAMES }, revokedAt: null },
  data: { revokedAt: new Date() },
});

console.log(`Revoked ${revoked.count} probe key(s).`);

const active = await prisma.apiKey.count({ where: { revokedAt: null } });
console.log(`Active keys remaining: ${active}`);

await prisma.$disconnect();
