-- CreateTable
CREATE TABLE "AiReferralVisit" (
    "day" DATE NOT NULL,
    "source" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "visits" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "AiReferralVisit_pkey" PRIMARY KEY ("day","source","path")
);
