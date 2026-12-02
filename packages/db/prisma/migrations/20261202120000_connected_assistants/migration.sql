-- CreateTable
CREATE TABLE "ConnectedAssistant" (
    "id" TEXT NOT NULL,
    "athleteId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "firstUsedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sealedToken" TEXT NOT NULL,
    "tokenId" TEXT,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "ConnectedAssistant_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ConnectedAssistant_athleteId_clientId_key" ON "ConnectedAssistant"("athleteId", "clientId");

-- AddForeignKey
ALTER TABLE "ConnectedAssistant" ADD CONSTRAINT "ConnectedAssistant_athleteId_fkey" FOREIGN KEY ("athleteId") REFERENCES "AthleteProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

