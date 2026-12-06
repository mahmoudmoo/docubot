-- DOC-27: the 0.70 default was tuned against the fake embedding provider. Real gemini-embedding-001
-- scores questions a document answers at ≈ 0.60–0.70 even before chunks were made topic-focused,
-- so most in-scope questions fell back. New default: 0.60 (calibration in docs/ARCHITECTURE.md).
ALTER TABLE "Bot" ALTER COLUMN "similarityThreshold" SET DEFAULT 0.6;

-- No API has ever written this column (per-bot settings come later), so every bot still on 0.7
-- holds the old default, not a choice someone made: move it to the new default. The column stays
-- NOT NULL, so an Instant Rollback to the previous API keeps working with these rows.
UPDATE "Bot" SET "similarityThreshold" = 0.6 WHERE "similarityThreshold" = 0.7;
