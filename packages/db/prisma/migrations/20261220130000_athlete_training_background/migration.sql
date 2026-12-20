-- ADR-218: what the athlete says they do, per sport. Additive and nullable.
ALTER TABLE "AthleteProfile" ADD COLUMN "trainingBackground" JSONB;
