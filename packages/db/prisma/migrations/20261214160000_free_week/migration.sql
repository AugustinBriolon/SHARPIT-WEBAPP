-- AlterTable: additive, nullable. Null = the free week of the month has never been used.
ALTER TABLE "AthleteProfile" ADD COLUMN "freeWeekUsedAt" TIMESTAMP(3);
