-- ADR-223: the heart through a day, a mean every ten minutes. Additive: a new table, no change to an existing one.
CREATE TABLE "DayHeart" (
    "athleteId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "bpm" SMALLINT[],
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DayHeart_pkey" PRIMARY KEY ("athleteId","date")
);

ALTER TABLE "DayHeart" ADD CONSTRAINT "DayHeart_athleteId_fkey" FOREIGN KEY ("athleteId") REFERENCES "AthleteProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
