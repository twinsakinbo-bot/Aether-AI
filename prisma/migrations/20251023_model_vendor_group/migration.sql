-- The catalogue gains the model's own vendor and family.
--
-- A user looking at a model wants to know who makes it, and that is not a
-- secret: Llama is Meta's and Claude is Anthropic's whichever backend happens
-- to serve it. The gateway's own backends stay private, and the public
-- catalogue never says which one served a request.
--
-- The two columns are what the catalogue filters on, so the model page can
-- group by family and by vendor without parsing model names in the browser.

ALTER TABLE "GatewayModel" ADD COLUMN IF NOT EXISTS "vendor" TEXT;
ALTER TABLE "GatewayModel" ADD COLUMN IF NOT EXISTS "group" TEXT;

CREATE INDEX IF NOT EXISTS "GatewayModel_vendor_idx" ON "GatewayModel"("vendor");
CREATE INDEX IF NOT EXISTS "GatewayModel_group_idx" ON "GatewayModel"("group");
