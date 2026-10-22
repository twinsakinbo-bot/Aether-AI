-- The gateway schema.
--
-- Aether moved from a chat application to an AI gateway. This migration adds
-- the tables that make it one:
--
--   Provider       a backend the gateway can route to. Rows are managed from
--                  the admin dashboard, so a new provider is added without a
--                  redeploy.
--   GatewayModel   the published catalogue. Each row is a model we publish
--                  under an id we own, pointing at an upstream model on a
--                  provider. The catalogue is deduplicated on
--                  `upstreamSignature`.
--   ApiKey         a user's gateway key. Only a SHA-256 digest is stored, so a
--                  database leak cannot be replayed against the gateway.
--   GatewayRequest one row per request that reached a provider, with the token
--                  counts the provider reported. The monthly allowance is the
--                  sum over the current calendar month.
--   Plan           the plan ceilings, so an operator can change an allowance
--                  without a redeploy.
--
-- The statements are written to be idempotent. The tables were applied with
-- `prisma db push` before this migration existed, so re-running it against a
-- database that already has them is a no-op rather than an error.

-- ---------------------------------------------------------------------------
-- Provider
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "Provider" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'openai-compatible',
    "apiUrl" TEXT,
    "model" TEXT NOT NULL,
    "apiKey" TEXT,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Provider_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "Provider_name_key" ON "Provider"("name");
CREATE INDEX IF NOT EXISTS "Provider_isEnabled_idx" ON "Provider"("isEnabled");
CREATE INDEX IF NOT EXISTS "Provider_priority_idx" ON "Provider"("priority");

-- ---------------------------------------------------------------------------
-- GatewayModel
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "GatewayModel" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "description" TEXT,
    "providerId" TEXT NOT NULL,
    "upstreamModel" TEXT NOT NULL,
    "upstreamSignature" TEXT,
    "contextWindow" INTEGER NOT NULL DEFAULT 128000,
    "maxOutputTokens" INTEGER NOT NULL DEFAULT 4096,
    "inputPricePerMillion" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "outputPricePerMillion" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "isFree" BOOLEAN NOT NULL DEFAULT true,
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "isAutoSelectable" BOOLEAN NOT NULL DEFAULT true,
    "tier" TEXT NOT NULL DEFAULT 'balanced',
    "capabilities" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GatewayModel_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "GatewayModel_slug_key" ON "GatewayModel"("slug");
CREATE INDEX IF NOT EXISTS "GatewayModel_providerId_idx" ON "GatewayModel"("providerId");
CREATE INDEX IF NOT EXISTS "GatewayModel_isEnabled_idx" ON "GatewayModel"("isEnabled");

-- ---------------------------------------------------------------------------
-- ApiKey
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "ApiKey" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "keyHash" TEXT NOT NULL,
    "keyPrefix" TEXT NOT NULL,
    "planOverride" TEXT,
    "lastUsedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApiKey_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ApiKey_keyHash_key" ON "ApiKey"("keyHash");
CREATE INDEX IF NOT EXISTS "ApiKey_userId_idx" ON "ApiKey"("userId");

-- ---------------------------------------------------------------------------
-- GatewayRequest
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "GatewayRequest" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "apiKeyId" TEXT,
    "modelSlug" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "upstreamModel" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "statusCode" INTEGER,
    "latencyMs" INTEGER NOT NULL DEFAULT 0,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "totalTokens" INTEGER NOT NULL DEFAULT 0,
    "fallbackTriggered" BOOLEAN NOT NULL DEFAULT false,
    "errorMessage" TEXT,
    "endpoint" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GatewayRequest_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "GatewayRequest_userId_createdAt_idx" ON "GatewayRequest"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "GatewayRequest_createdAt_idx" ON "GatewayRequest"("createdAt");
CREATE INDEX IF NOT EXISTS "GatewayRequest_modelSlug_idx" ON "GatewayRequest"("modelSlug");

-- ---------------------------------------------------------------------------
-- Plan
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "Plan" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "monthlyTokens" INTEGER NOT NULL DEFAULT 1000000,
    "monthlyRequests" INTEGER NOT NULL DEFAULT 1000,
    "priceCents" INTEGER NOT NULL DEFAULT 0,
    "features" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Plan_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "Plan_slug_key" ON "Plan"("slug");

-- ---------------------------------------------------------------------------
-- Additions to existing tables
-- ---------------------------------------------------------------------------

-- The admin role. The account is an operator when this is 'ADMIN'.
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "role" TEXT NOT NULL DEFAULT 'USER';

-- Links a provider event to the provider row it came from. The existing
-- `provider` column keeps the name, so old rows stay readable.
ALTER TABLE "ProviderEvent" ADD COLUMN IF NOT EXISTS "providerId" TEXT;
CREATE INDEX IF NOT EXISTS "ProviderEvent_providerId_idx" ON "ProviderEvent"("providerId");

-- ---------------------------------------------------------------------------
-- Foreign keys
-- ---------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'GatewayModel_providerId_fkey') THEN
        ALTER TABLE "GatewayModel" ADD CONSTRAINT "GatewayModel_providerId_fkey"
            FOREIGN KEY ("providerId") REFERENCES "Provider"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ApiKey_userId_fkey') THEN
        ALTER TABLE "ApiKey" ADD CONSTRAINT "ApiKey_userId_fkey"
            FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'GatewayRequest_userId_fkey') THEN
        ALTER TABLE "GatewayRequest" ADD CONSTRAINT "GatewayRequest_userId_fkey"
            FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'GatewayRequest_apiKeyId_fkey') THEN
        ALTER TABLE "GatewayRequest" ADD CONSTRAINT "GatewayRequest_apiKeyId_fkey"
            FOREIGN KEY ("apiKeyId") REFERENCES "ApiKey"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ProviderEvent_providerId_fkey') THEN
        ALTER TABLE "ProviderEvent" ADD CONSTRAINT "ProviderEvent_providerId_fkey"
            FOREIGN KEY ("providerId") REFERENCES "Provider"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;
