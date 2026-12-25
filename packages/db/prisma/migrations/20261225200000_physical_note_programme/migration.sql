-- ADR-232: the exercise programme an athlete follows for a zone, and since when. Additive and nullable.
ALTER TABLE "PhysicalNote" ADD COLUMN "programmeId" TEXT;
ALTER TABLE "PhysicalNote" ADD COLUMN "programmeStartedAt" TIMESTAMP(3);
