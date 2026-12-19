-- ADR-214: when a zone's pain was felt, and the session it was tied to. Additive and nullable.
CREATE TYPE "PainMoment" AS ENUM ('WAKING', 'DURING', 'AFTER', 'REST');

ALTER TABLE "PhysicalCheckin"
  ADD COLUMN "moment" "PainMoment",
  ADD COLUMN "activityId" TEXT,
  ADD COLUMN "plannedSessionId" TEXT;
