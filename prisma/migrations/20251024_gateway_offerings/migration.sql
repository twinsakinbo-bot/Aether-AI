-- Every provider that serves a published model.
--
-- A published model keeps one catalogue row, so the catalogue never shows the
-- same model twice. That leaves nowhere to record the other providers that
-- also serve the same model, and without that the gateway has no way to fail
-- over to the same model on a different backend when the first one refuses
-- the request.
CREATE TABLE "GatewayOffering" (
    "id" TEXT NOT NULL,
    "modelId" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "upstreamModel" TEXT NOT NULL,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "isLive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GatewayOffering_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "GatewayOffering_modelId_providerId_key" ON "GatewayOffering"("modelId", "providerId");
CREATE INDEX "GatewayOffering_providerId_idx" ON "GatewayOffering"("providerId");
CREATE INDEX "GatewayOffering_modelId_idx" ON "GatewayOffering"("modelId");

ALTER TABLE "GatewayOffering" ADD CONSTRAINT "GatewayOffering_modelId_fkey"
    FOREIGN KEY ("modelId") REFERENCES "GatewayModel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "GatewayOffering" ADD CONSTRAINT "GatewayOffering_providerId_fkey"
    FOREIGN KEY ("providerId") REFERENCES "Provider"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The catalogue is looked up by signature when a model moves between
-- providers.
CREATE INDEX "GatewayModel_upstreamSignature_idx" ON "GatewayModel"("upstreamSignature");
