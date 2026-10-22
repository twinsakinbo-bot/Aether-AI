-- The Team plan is now Business.
--
-- An account's plan is stored as a slug on the user row, so renaming a plan
-- without migrating the rows silently downgrades everyone on it: the slug no
-- longer matches a plan, the allowance falls back to the free one, and the
-- account loses access to the metered models.
--
-- The application also carries an alias for this, so an account that was not
-- migrated still resolves to the plan it was paying for. This migration makes
-- the stored data match.

UPDATE "User" SET "plan" = 'business' WHERE "plan" = 'team';

-- The old plan row is renamed rather than dropped, so a plan id that is still
-- referenced somewhere resolves to the same allowance.
UPDATE "Plan" SET "slug" = 'business', "name" = 'Business' WHERE "slug" = 'team';
