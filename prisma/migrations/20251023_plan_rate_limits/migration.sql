-- The plan model changes with the pricing model.
--
-- A plan buys tokens. Every plan reaches every model, and the only things
-- that differ are the monthly token allowance and the rate limits that keep
-- one account from taking the service down for everyone else.
--
-- The monthly request allowance is gone, and it was never the right unit. A
-- call can be one token or a million, so a limit on the number of calls
-- punished a caller who sent many small requests over one who sent a few
-- large ones, for the same spend.
--
-- The request allowance column was dropped in 20251022_plan_tokens_only. This
-- migration makes the allowance nullable so the Unlimited plan can have no
-- monthly cap, adds the per-minute rate limits, and adds the yearly price.

-- The monthly allowance becomes nullable, for a plan with no monthly cap.
ALTER TABLE "Plan" ALTER COLUMN "monthlyTokens" DROP NOT NULL;

-- The per-minute guards.
ALTER TABLE "Plan" ADD COLUMN IF NOT EXISTS "rateLimitPerMinute" INTEGER NOT NULL DEFAULT 60;
ALTER TABLE "Plan" ADD COLUMN IF NOT EXISTS "tokensPerMinute" INTEGER NOT NULL DEFAULT 100000;

-- The yearly price, which is ten months of the monthly one.
ALTER TABLE "Plan" ADD COLUMN IF NOT EXISTS "yearlyPriceCents" INTEGER NOT NULL DEFAULT 0;

-- The features column was never read by anything. The feature list lives in
-- the plan catalogue, which is the source of truth.
ALTER TABLE "Plan" DROP COLUMN IF EXISTS "features";
