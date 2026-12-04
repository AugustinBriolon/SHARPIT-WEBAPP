-- CreateTable
CREATE TABLE "LiveActivityToken" (
    "id" TEXT NOT NULL,
    "athleteId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "environment" TEXT NOT NULL DEFAULT 'production',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LiveActivityToken_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "LiveActivityToken_token_key" ON "LiveActivityToken"("token");

-- CreateIndex
CREATE INDEX "LiveActivityToken_athleteId_kind_idx" ON "LiveActivityToken"("athleteId", "kind");

-- AddForeignKey
ALTER TABLE "LiveActivityToken" ADD CONSTRAINT "LiveActivityToken_athleteId_fkey" FOREIGN KEY ("athleteId") REFERENCES "AthleteProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
