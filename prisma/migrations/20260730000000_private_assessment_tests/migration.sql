ALTER TABLE "Assessment"
ADD COLUMN "testFiles" JSONB NOT NULL DEFAULT '{}'::jsonb;
