-- ADR-243: what the athlete says of a declared condition after a session. New table only.
CREATE TABLE "HealthGroundCheckin" (
    "id" TEXT NOT NULL,
    "athleteId" TEXT NOT NULL,
    "groundKey" TEXT NOT NULL,
    "activityId" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HealthGroundCheckin_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "HealthGroundCheckin_athleteId_activityId_groundKey_key" ON "HealthGroundCheckin"("athleteId", "activityId", "groundKey");

CREATE INDEX "HealthGroundCheckin_athleteId_updatedAt_idx" ON "HealthGroundCheckin"("athleteId", "updatedAt");

ALTER TABLE "HealthGroundCheckin" ADD CONSTRAINT "HealthGroundCheckin_athleteId_fkey" FOREIGN KEY ("athleteId") REFERENCES "AthleteProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "HealthGroundCheckin" ADD CONSTRAINT "HealthGroundCheckin_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "Activity"("id") ON DELETE CASCADE ON UPDATE CASCADE;
