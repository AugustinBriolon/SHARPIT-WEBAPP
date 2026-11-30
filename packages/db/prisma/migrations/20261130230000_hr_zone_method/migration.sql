-- CreateEnum
CREATE TYPE "HrZoneMethod" AS ENUM ('LTHR', 'MAX_HR', 'HR_RESERVE');

-- AlterTable
ALTER TABLE "AthleteProfile" ADD COLUMN     "hrZoneMethod" "HrZoneMethod" NOT NULL DEFAULT 'LTHR',
ADD COLUMN     "hrZoneMethodBefore" "HrZoneMethod",
ADD COLUMN     "hrZoneMethodSince" TEXT;
