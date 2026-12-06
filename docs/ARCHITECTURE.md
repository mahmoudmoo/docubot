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
  (text fixtures in `apps/api/prisma/fixtures/`, chunked by the ingestion chunker and embedded with the configured provider, `FakeAiProvider` by default) and
  conversations #1038–#1042. It runs in one transaction and does nothing if the owner already exists.
- Integration tests use `apps/api/test/db.ts` (one Testcontainers Postgres per run, migrated once, truncated
  before each test) and the factories in `apps/api/test/factories/`. Set `TEST_DATABASE_URL` to reuse the
  `db-test` service from `docker-compose.yml` (port 5433) instead of starting a container.

## Ingestion

Every uploaded document goes `PROCESSING` → `READY` (with its chunk count) or `FAILED` (with a safe
error code the dashboard translates). Code: `apps/api/src/ingestion/` and `apps/api/src/ai/`.

```mermaid
sequenceDiagram
    autonumber
    actor Owner as Owner (dashboard)
    participant API as API (Vercel Function)
    participant PG as Postgres (Document, Chunk, pgboss)
    participant Gemini as Gemini API

    Owner->>API: POST /documents (file)
    API->>PG: INSERT Document (PROCESSING, extracted text)
    API->>PG: pg-boss send ingest-document {documentId}
    API-->>Owner: 201 [PROCESSING]
    Note over API: waitUntil(drain): the instance keeps running after the response
    loop until no job is due or the time budget is spent
        API->>PG: maintain (expire jobs of dead invocations), fetch ≤ 2 jobs (SKIP LOCKED)
        API->>PG: load Document by id (skip unless PROCESSING)
        API->>API: chunk text (~800 tokens, ~120 overlap)
        API->>Gemini: batchEmbedContents (≤ 100 texts, RETRIEVAL_DOCUMENT, 768 dims)
        alt success
            Gemini-->>API: vectors
            API->>PG: one transaction: READY + chunkCount, delete old chunks, insert new chunks
            API->>PG: complete job
        else 429 / 5xx / timeout
            API->>Gemini: retry ×3 in the call (1 s, 2 s, 4 s + jitter, honours Retry-After)
            API->>PG: fail job → pg-boss retries it (3×, ~10 s → 20 s → 40 s backoff)
            Note over API,PG: last attempt failed → Document FAILED (EMBEDDING_FAILED / TIMEOUT)
        end
    end
    API->>PG: Documents PROCESSING > 15 min (job lost) → FAILED (TIMEOUT)
    loop every 3 s while a document is PROCESSING
        Owner->>API: GET /documents
        API-->>Owner: statuses (and kicks another drain in the background)
    end
```

### No worker process: on-demand drains

Production runs on Vercel Functions, which have no long-running process for `boss.work()`, and Hobby
cron runs at most once a day. The `ingest-document` queue is therefore **drained on demand** by
`IngestionWorker.drain()`, started by `IngestionTrigger.kick()` without delaying the response:

1. **After an upload** — inside the upload request, via `waitUntil` from `@vercel/functions`. This drain
   also waits (polling every 5 s) for retries scheduled with backoff while documents are still
   `PROCESSING`, so a rate-limited document is normally finished in the same invocation.
2. **While the dashboard polls** — `GET /documents` kicks a drain when the workspace still has
   `PROCESSING` documents (the dashboard polls every 3 s in that case). This picks up retries whose
   backoff outlived the upload invocation.
3. **Daily Vercel Cron** — `GET /internal/ingestion/drain` (03:00 UTC, `apps/api/vercel.json`),
   authenticated with `Authorization: Bearer $CRON_SECRET`; closed (401) when `CRON_SECRET` is unset.

Bounds per invocation (`DEFAULT_INGESTION_SETTINGS`): 2 jobs in parallel, a 270 s budget (the Hobby
function limit is 300 s), 90 s per attempt (a new job only starts if a whole attempt still fits), job
expiry 120 s. One drain at a time per instance; several instances are safe because pg-boss claims jobs
with `SKIP LOCKED`. Each drain first runs pg-boss maintenance (`supervise`), which puts jobs of an
invocation that was killed mid-attempt back into retry, and ends by failing documents that have been
`PROCESSING` for more than 15 minutes (their job was lost) with `TIMEOUT` — so no document stays
`PROCESSING` forever.

Locally, in tests and in E2E the same code runs: `waitUntil` is a no-op and the Node process finishes
the drain itself.

### Chunking

`chunker.ts` splits recursively: paragraphs → sentences (`. ! ? ؟ ۔ ،` and line breaks) → words, then
packs pieces greedily into chunks of at most **3 200 characters (~800 tokens)**, each starting with the
last **~480 characters (~120 tokens)** of the previous chunk, cut at a word boundary. Words are never split
(only a single "word" longer than a whole chunk is). Fragments under 40 characters are dropped unless they
are the whole document. Markdown documents start a new chunk at every heading and prefix each chunk with
its nearest heading.

Why these sizes: ~800 tokens holds a whole answer with its context (a price-list section, a policy
paragraph) while keeping each chunk about one topic; the 15 % overlap keeps a sentence that straddles a
border whole in at least one chunk. **Tuning:** change `DEFAULT_MAX_CHUNK_CHARS` /
`DEFAULT_OVERLAP_CHARS` in `chunker.ts` (smaller chunks → more precise citations but less context per
hit; more overlap → fewer cut sentences but more duplicate vectors), then re-index documents (DOC-12).
Tokens are estimated as 4 characters; Arabic uses more tokens per character, still far below the
embedding model's input limit.

### Embeddings and failures

- `AI_PROVIDER=gemini` → `GeminiEmbeddingProvider` (REST `batchEmbedContents` on
  `generativelanguage.googleapis.com` only, model `GEMINI_EMBEDDING_MODEL`, `outputDimensionality: 768`,
  `RETRIEVAL_DOCUMENT` for chunks and `RETRIEVAL_QUERY` for questions, vectors L2-normalised). Up to 100
  texts per request, 20 s timeout per call, 4 attempts on 429/5xx/network errors/timeouts with exponential
  backoff and jitter. The key travels only in the `x-goog-api-key` header and is never logged.
  `AI_PROVIDER=fake` → `FakeAiProvider` (tests, CI, local dev; refused in production).
- Job handler (`IngestionService`): skips a document that is not `PROCESSING` (idempotent), replaces its
  chunks in one transaction (re-index safe), logs ids, counts, durations and the provider name — never
  document text. The job payload holds only the document id.
- Error codes stored in `Document.error`: `EMBEDDING_FAILED` (the provider kept failing or rejected the
  request), `TIMEOUT` (an attempt ran out of time, or the job was lost), `INGESTION_FAILED` (another error,
  e.g. the database, after every retry), `NO_TEXT_FOUND` (nothing to embed). Upload-time codes
  (`EXTRACTION_*`, `ENQUEUE_FAILED`) are set by DOC-10.
