-- The kind of work a model does.
--
-- A gateway serves more than chat. A speech model turns text into audio, a
-- transcription model turns audio into text, and an image model makes
-- pictures. Each has its own endpoint, so the catalogue has to say which is
-- which.
ALTER TABLE "GatewayModel" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'chat';

CREATE INDEX "GatewayModel_kind_idx" ON "GatewayModel"("kind");
