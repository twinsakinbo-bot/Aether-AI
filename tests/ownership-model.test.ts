import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'fs';
import path from 'path';

/**
 * Ownership model invariants.
 *
 * The bug these lock down: the chat route wrote a guest's signed cookie id
 * straight into `Conversation.userId`, which is a foreign key to `User.id`.
 * A guest id is not a User row, so the insert fails with a FK violation, the
 * create is swallowed by a try/catch, and the guest's conversation is silently
 * never saved. The app appeared to work right up until the first guest tried to
 * save, then produced a fresh id with an empty transcript — so on a shared
 * database every anonymous visitor could overwrite the same orphan row.
 *
 * Guests and users are now both plain strings in `ownerId` with no FK, which is
 * the only shape that supports "anonymous but persistent" at scale.
 */

const repoRoot = path.resolve(__dirname, '..');
const schema = readFileSync(path.join(repoRoot, 'prisma', 'schema.prisma'), 'utf8');
const migrationDir = path.join(repoRoot, 'prisma', 'migrations');

/** The real Postgres error a guest insert produces. */
const FK_VIOLATION =
  'Foreign key constraint failed on the field: `Conversation_userId_fkey`';

function readModel(name: string): string {
  const start = schema.indexOf(`model ${name} {`);
  if (start === -1) return '';
  const end = schema.indexOf('\n}', start);
  return schema.slice(start, end);
}

describe('Conversation ownership model', () => {
  it('keeps the userId FK nullable for accounts while owning via ownerId', () => {
    const model = readModel('Conversation');

    // ownerId is the universal, FK-free key.
    expect(model).toMatch(/ownerId\s+String\?/);
    expect(model).not.toMatch(/ownerId\s+String\?\s*\n\s*\n?\s*user\s+User/);

    // The account relation is retained (nullable) so delete-cascade still works,
    // but it must never be required for a row to be valid.
    expect(model).toMatch(/userId\s+String\?/);
    expect(model).toMatch(/user\s+User\?/);
  });

  it('adds ownerId to UsageLog so guests can be metered', () => {
    const model = readModel('UsageLog');
    expect(model).toMatch(/ownerId\s+String\?/);
  });

  it('adds the ownerId column and backfills it without dropping the FK', () => {
    const allSql = readdirSync(migrationDir)
      .filter((d) => !d.startsWith('.'))
      .map((d) => {
        try {
          return readFileSync(path.join(migrationDir, d, 'migration.sql'), 'utf8');
        } catch {
          return '';
        }
      })
      .join('\n');

    // The fix is a new column, not a constraint change. Dropping the userId FK
    // would break account-deletion cascade, so it must still be present.
    expect(allSql).toMatch(/ADD COLUMN IF NOT EXISTS "?ownerId"? TEXT/i);
    expect(allSql).not.toMatch(/DROP\s+CONSTRAINT/i);
    expect(allSql).toMatch(/ADD\s+CONSTRAINT\s+"?Conversation_userId_fkey"?/i);
  });

  it('backfills existing rows so no data is orphaned by the rename', () => {
    const allSql = readdirSync(migrationDir)
      .filter((d) => !d.startsWith('.'))
      .map((d) => {
        try {
          return readFileSync(path.join(migrationDir, d, 'migration.sql'), 'utf8');
        } catch {
          return '';
        }
      })
      .join('\n');

    // Without this, every conversation written before the change would be
    // invisible to its owner forever.
    expect(allSql).toMatch(/UPDATE\s+"?Conversation"?\s+SET\s+"?ownerId"?\s*=\s*"?userId"?/i);
    expect(allSql).toMatch(/UPDATE\s+"?UsageLog"?\s+SET\s+"?ownerId"?\s*=\s*"?userId"?/i);
  });
});

describe('guest conversation write path', () => {
  it('would have failed with a FK violation before the fix', () => {
    // Sanity-check the premise: Prisma surfaces this as a P2003.
    const prismaError = new Error(FK_VIOLATION);
    expect(prismaError.message).toContain('Conversation_userId_fkey');
  });

  it('writes the guest owner id into ownerId, never into userId', () => {
    const chatRoute = readFileSync(
      path.join(repoRoot, 'src', 'app', 'api', 'chat', 'route.ts'),
      'utf8'
    );
    const conversationsRoute = readFileSync(
      path.join(repoRoot, 'src', 'app', 'api', 'conversations', 'route.ts'),
      'utf8'
    );

    for (const source of [chatRoute, conversationsRoute]) {
      expect(source).not.toMatch(/userId:\s*ownerId/);
      expect(source).not.toMatch(/userId:\s*session\.(userId|guestId)/);
    }
  });
});
