-- DropIndex
DROP INDEX "Scorecard_sessionId_key";

-- CreateIndex
CREATE INDEX "Scorecard_sessionId_version_idx" ON "Scorecard"("sessionId", "version");
