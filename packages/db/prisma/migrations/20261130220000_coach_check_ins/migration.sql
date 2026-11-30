-- CreateTable
CREATE TABLE "CoachCheckIn" (
    "id" TEXT NOT NULL,
    "athleteId" TEXT NOT NULL,
    "instruction" TEXT NOT NULL,
    "moment" TEXT NOT NULL,
    "weekdays" INTEGER[],
    "once" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "lastRunDay" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CoachCheckIn_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CoachCheckIn_athleteId_idx" ON "CoachCheckIn"("athleteId");

-- AddForeignKey
ALTER TABLE "CoachCheckIn" ADD CONSTRAINT "CoachCheckIn_athleteId_fkey" FOREIGN KEY ("athleteId") REFERENCES "AthleteProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

