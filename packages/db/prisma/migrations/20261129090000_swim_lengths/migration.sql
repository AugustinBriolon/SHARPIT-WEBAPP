-- A pool swim's lengths, read from the watch's FIT file. Additive: one nullable column, no row is touched.
ALTER TABLE "SwimMetrics" ADD COLUMN "lengths" JSONB;
