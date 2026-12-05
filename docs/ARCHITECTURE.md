# DocuBot — Architecture

## Data model

PostgreSQL 16 with the `pgvector` extension, managed by Prisma 7
([`apps/api/prisma/schema.prisma`](../apps/api/prisma/schema.prisma)). All ids are `cuid2`; every
table has `createdAt` / `updatedAt`.

```mermaid
erDiagram
    User ||--o| Workspace : owns
    User ||--o{ RefreshToken : has
    Workspace ||--o{ Document : contains
    Workspace ||--o{ Chunk : "tenant of"
    Workspace ||--o| Bot : has
    Workspace ||--o{ Conversation : "tenant of"
    Workspace ||--o{ Message : "tenant of"
    Document ||--o{ Chunk : "split into (cascade)"
    Bot ||--o{ Conversation : handles
    Conversation ||--o{ Message : "contains (cascade)"

    User {
        string id PK
        string email UK "lower-cased (CHECK)"
        string passwordHash "argon2id"
        string name
    }
    Workspace {
        string id PK
        string ownerId FK,UK "1:1 in MVP"
        string name "nullable"
        string website "nullable"
        enum defaultLanguage "AUTO | AR | EN"
        enum fallbackMode "ASK_EMAIL | SAY_ONLY"
        int onboardingStep "1-4 (CHECK)"
        datetime onboardingCompletedAt "nullable"
    }
    RefreshToken {
        string id PK
        string userId FK
        string tokenHash UK "hash only, never the token"
        datetime expiresAt
        datetime revokedAt "nullable"
        string replacedById "nullable, rotation chain"
        string userAgent "nullable"
        string ip "nullable"
    }
    Document {
        string id PK
        string workspaceId FK
        string name
        enum type "PDF | DOCX | TXT | MD | TEXT"
        enum status "PROCESSING | READY | FAILED"
        text content "extracted text"
        int sizeBytes
        int chunkCount
        string error "nullable"
    }
    Chunk {
        string id PK
        string documentId FK
        string workspaceId FK
        int index "unique per document"
        text content
        int tokenCount
        vector embedding "vector(768), HNSW cosine index"
    }
    Bot {
        string id PK
        string workspaceId FK,UK
        string publicKey UK "bot_ + 16 chars"
        string name
        string welcomeMessage
        string color "#RRGGBB (CHECK)"
        string[] suggestedQuestions
        string[] allowedDomains
        float similarityThreshold "default 0.7, 0-1 (CHECK)"
    }
    Conversation {
        string id PK
        string workspaceId FK
        string botId FK
        int number "unique per workspace (#1042)"
        enum source "PLAYGROUND | WIDGET"
        string visitorId "nullable"
        enum language "AR | EN, nullable"
        enum status "ANSWERED | UNANSWERED"
        boolean hasNegativeFeedback
        string leadEmail "nullable"
        datetime lastMessageAt
    }
    Message {
        string id PK
        string conversationId FK
        string workspaceId FK
        enum role "USER | ASSISTANT"
        text content
        enum language "AR | EN, nullable"
        boolean fallback
        json sources "[{documentId, documentName, chunkId, score}]"
        json retrieval "nullable, top-k debug"
        enum feedback "NONE | UP | DOWN"
        int latencyMs "nullable"
    }
```

### Conventions

- **Tenant isolation.** Every table holding customer data (`Document`, `Chunk`, `Bot`, `Conversation`,
  `Message`) carries `workspaceId`, so each query can be scoped to the authenticated user's workspace without
  a join. Deleting a workspace cascades to all of its data.
- **Vector search** goes through `VectorRepository` (raw SQL — Prisma cannot read or write `vector`
  columns). `searchSimilar(workspaceId, embedding, k)` always filters by `workspaceId` and returns
  `score = 1 - cosine_distance`. The HNSW index is approximate and filters after the graph scan, so the query
  enables pgvector's iterative scan (`hnsw.iterative_scan = strict_order`) to still return `k` rows of one
  workspace in exact score order.
- **Invariants in the database.** CHECK constraints back up application validation: lower-cased emails,
  onboarding step 1–4, `#RRGGBB` bot colour, `bot_` public-key format, similarity threshold in [0, 1].
- **Secrets** are never stored in plain text: passwords as argon2id hashes, refresh tokens as hashes.

### Migrations

- `pnpm db:migrate` applies the committed migrations (`prisma migrate deploy`) — the same command CI and
  production run.
- `pnpm db:migrate:dev --name <change>` creates a new migration from schema changes. Prisma has no HNSW
  index type, so it proposes `DROP INDEX "Chunk_embedding_hnsw_idx"` in every new migration: **delete that
  statement before committing.** The integration suite fails if the index is missing.
- Raw SQL that the schema language cannot express (the HNSW index, CHECK constraints) lives in its own
  migration with comments explaining each statement.

### Seed and test data

- `pnpm db:seed` creates the Smile Care demo from the prototype: owner `owner@smilecare.example`
  (password from `SEED_OWNER_PASSWORD`), workspace, bot "Smile Assistant", the five demo documents
  (text fixtures in `apps/api/prisma/fixtures/`, chunked and embedded with `FakeAiProvider`) and
  conversations #1038–#1042. It runs in one transaction and does nothing if the owner already exists.
- Integration tests use `apps/api/test/db.ts` (one Testcontainers Postgres per run, migrated once, truncated
  before each test) and the factories in `apps/api/test/factories/`. Set `TEST_DATABASE_URL` to reuse the
  `db-test` service from `docker-compose.yml` (port 5433) instead of starting a container.
