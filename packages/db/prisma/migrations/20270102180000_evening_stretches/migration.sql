-- ADR-268: stretching evenings beside the plan. Additive.
CREATE TYPE "EveningStretchStatus" AS ENUM ('PLANNED', 'DONE', 'REMOVED');

ALTER TABLE "AthleteProfile" ADD COLUMN "eveningStretches" JSONB;

CREATE TABLE "EveningStretch" (
  "id" TEXT NOT NULL,
  "athleteId" TEXT NOT NULL,
  "day" DATE NOT NULL,
  "status" "EveningStretchStatus" NOT NULL DEFAULT 'PLANNED',
  "startMin" INTEGER,
  "minutes" INTEGER,
  "focus" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "EveningStretch_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "EveningStretch_athleteId_day_key" ON "EveningStretch"("athleteId", "day");

ALTER TABLE "EveningStretch" ADD CONSTRAINT "EveningStretch_athleteId_fkey"
  FOREIGN KEY ("athleteId") REFERENCES "AthleteProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
