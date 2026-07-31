ALTER TABLE "Assessment" ADD COLUMN "interviewPlan" JSONB;

ALTER TABLE "AssessmentSession"
  ADD COLUMN "consentedAt" TIMESTAMP(3),
  ADD COLUMN "startedAt" TIMESTAMP(3),
  ADD COLUMN "roomName" TEXT,
  ADD COLUMN "nextEventSequence" INTEGER NOT NULL DEFAULT 1;

ALTER TABLE "SessionEvent"
  ADD COLUMN "sourceEventId" TEXT,
  ADD COLUMN "sequence" INTEGER,
  ADD COLUMN "occurredAt" TIMESTAMP(3);

UPDATE "SessionEvent" SET "occurredAt" = "createdAt" WHERE "occurredAt" IS NULL;

CREATE UNIQUE INDEX "SessionEvent_sourceEventId_key" ON "SessionEvent"("sourceEventId");
CREATE UNIQUE INDEX "SessionEvent_sessionId_sequence_key" ON "SessionEvent"("sessionId", "sequence");
