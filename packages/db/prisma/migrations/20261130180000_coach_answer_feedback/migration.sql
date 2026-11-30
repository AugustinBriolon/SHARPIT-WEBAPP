-- CreateTable
CREATE TABLE "CoachAnswerFeedback" (
    "id" TEXT NOT NULL,
    "athleteId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "note" TEXT,
    "answerText" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CoachAnswerFeedback_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CoachAnswerFeedback_createdAt_idx" ON "CoachAnswerFeedback"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "CoachAnswerFeedback_athleteId_messageId_key" ON "CoachAnswerFeedback"("athleteId", "messageId");

-- AddForeignKey
ALTER TABLE "CoachAnswerFeedback" ADD CONSTRAINT "CoachAnswerFeedback_athleteId_fkey" FOREIGN KEY ("athleteId") REFERENCES "AthleteProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
