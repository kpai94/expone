ALTER TABLE "Assessment"
ADD COLUMN "testFeedbackRules" JSONB NOT NULL DEFAULT '[]'::jsonb;
