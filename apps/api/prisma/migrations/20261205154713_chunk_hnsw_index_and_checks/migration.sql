-- Raw SQL that Prisma's schema language cannot express.

-- Approximate nearest-neighbour index for RAG retrieval. Cosine ops match the
-- `<=>` operator used by VectorRepository.searchSimilar (score = 1 - cosine distance).
-- HNSW (vs IVFFlat) needs no training data, so it works on an empty table.
CREATE INDEX "Chunk_embedding_hnsw_idx" ON "Chunk" USING hnsw ("embedding" vector_cosine_ops);

-- Emails are compared case-insensitively by storing them lower-cased; the
-- constraint stops a code path from creating "Owner@x" next to "owner@x".
ALTER TABLE "User" ADD CONSTRAINT "User_email_lowercase_check" CHECK ("email" = lower("email"));

-- The onboarding wizard has exactly four steps.
ALTER TABLE "Workspace" ADD CONSTRAINT "Workspace_onboardingStep_check" CHECK ("onboardingStep" BETWEEN 1 AND 4);

-- Public widget key format: bot_ + 16 URL-safe characters.
ALTER TABLE "Bot" ADD CONSTRAINT "Bot_publicKey_format_check" CHECK ("publicKey" ~ '^bot_[A-Za-z0-9]{16}$');

-- The widget renders this value into CSS; only plain #RRGGBB hex is allowed.
ALTER TABLE "Bot" ADD CONSTRAINT "Bot_color_hex_check" CHECK ("color" ~ '^#[0-9A-Fa-f]{6}$');

-- Similarity threshold is a cosine score in [0, 1].
ALTER TABLE "Bot" ADD CONSTRAINT "Bot_similarityThreshold_range_check" CHECK ("similarityThreshold" >= 0 AND "similarityThreshold" <= 1);
