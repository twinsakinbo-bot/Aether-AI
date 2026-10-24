-- The free plan grants ten million tokens at sign-up and then a daily
-- ceiling, instead of a monthly allowance that resets.
ALTER TABLE "Plan" ADD COLUMN "signupTokens" INTEGER;
ALTER TABLE "Plan" ADD COLUMN "dailyTokens" INTEGER;

-- The free plan is now a sign-up grant and a daily ceiling.
UPDATE "Plan"
SET "monthlyTokens" = NULL,
    "signupTokens" = 10000000,
    "dailyTokens" = 1000000
WHERE "slug" = 'free';

-- The paid plans keep their monthly allowance and gain a daily ceiling, which
-- is a burst guard rather than an allowance.
UPDATE "Plan" SET "dailyTokens" = 2000000 WHERE "slug" = 'starter';
UPDATE "Plan" SET "dailyTokens" = 5000000 WHERE "slug" = 'pro';
UPDATE "Plan" SET "dailyTokens" = 20000000 WHERE "slug" = 'business';
UPDATE "Plan" SET "dailyTokens" = 50000000 WHERE "slug" = 'unlimited';
