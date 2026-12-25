-- ADR-224: the exact sport a watch recorded, and what it measured of it. Additive and nullable.
ALTER TABLE "Activity" ADD COLUMN "sport" TEXT;
ALTER TABLE "Activity" ADD COLUMN "measures" JSONB;
