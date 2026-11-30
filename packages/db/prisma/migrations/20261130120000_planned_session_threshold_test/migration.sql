-- A guided threshold test is marked on its planned session (ADR-157). Additive: one nullable column, no row is touched.
ALTER TABLE "PlannedSession" ADD COLUMN "thresholdTest" TEXT;
