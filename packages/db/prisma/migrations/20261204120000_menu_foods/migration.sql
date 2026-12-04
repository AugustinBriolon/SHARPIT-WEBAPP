-- AlterEnum
ALTER TYPE "FoodProductSource" ADD VALUE 'MENU';

-- AlterTable
ALTER TABLE "FoodProduct" ADD COLUMN "country" TEXT,
ADD COLUMN "sourceUrl" TEXT;

-- CreateIndex
CREATE INDEX "FoodProduct_source_country_brand_idx" ON "FoodProduct"("source", "country", "brand");
