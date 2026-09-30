-- Ownership model fix.
--
-- Goal: let anonymous (guest) users persist conversations and have quotas
-- enforced against them, without needing a `User` row to point at.
--
-- The bug: `Conversation.userId` is a foreign key to `User.id`. The chat route
-- wrote the guest's signed cookie id (`guest_<uuid>`) into that column, which is
-- not a User id, so every guest write raised `Conversation_userId_fkey`. The
-- error was swallowed by a try/catch in the route, so guest conversations were
-- silently never persisted.
--
-- Fix: add a plain, FK-free `ownerId` that holds either a user id or a guest
-- id, and point all ownership reads and writes at it. The existing nullable
-- `userId` FK is intentionally KEPT so account deletion still cascades and
-- real accounts keep a relational link; guests simply leave it null.

-- 1. New universal owner key.
ALTER TABLE "Conversation" ADD COLUMN IF NOT EXISTS "ownerId" TEXT;
ALTER TABLE "UsageLog" ADD COLUMN IF NOT EXISTS "ownerId" TEXT;

-- 2. Backfill so nobody loses access to data written before this change.
UPDATE "Conversation" SET "ownerId" = "userId" WHERE "ownerId" IS NULL AND "userId" IS NOT NULL;
UPDATE "UsageLog" SET "ownerId" = "userId" WHERE "ownerId" IS NULL AND "userId" IS NOT NULL;

-- 3. One usage row per (owner, day). `recordUsage` previously did a
--    find-then-update, which under concurrency lost increments and could create
--    duplicate rows for the same day. The unique key makes an atomic upsert
--    correct and is what the quota aggregation depends on.
CREATE UNIQUE INDEX IF NOT EXISTS "UsageLog_ownerId_date_key" ON "UsageLog"("ownerId", "date");

-- 4. Indexes for the hot paths. Conversation lists are always filtered by owner
--    and sorted by recency; transcripts are always read per conversation in
--    time order; the quota check aggregates usage per owner per day.
CREATE INDEX IF NOT EXISTS "Conversation_ownerId_updatedAt_idx" ON "Conversation"("ownerId", "updatedAt" DESC);
CREATE INDEX IF NOT EXISTS "UsageLog_ownerId_date_idx" ON "UsageLog"("ownerId", "date");
CREATE INDEX IF NOT EXISTS "Message_conversationId_createdAt_idx" ON "Message"("conversationId", "createdAt");
CREATE INDEX IF NOT EXISTS "ProviderEvent_createdAt_idx" ON "ProviderEvent"("createdAt");
