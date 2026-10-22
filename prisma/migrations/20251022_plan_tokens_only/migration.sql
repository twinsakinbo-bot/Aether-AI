-- A plan caps tokens and nothing else.
--
-- The request allowance was removed. It was arbitrary: a call can be one
-- token or a million, so a limit on the number of calls punished a caller
-- who sent many small requests over one that sent few large ones, for the
-- same spend. Tokens are what the plan is priced against, so tokens are
-- what it limits.
--
-- The column is dropped rather than left unused, so the table says what it
-- actually means.

ALTER TABLE "Plan" DROP COLUMN IF EXISTS "monthlyRequests";
