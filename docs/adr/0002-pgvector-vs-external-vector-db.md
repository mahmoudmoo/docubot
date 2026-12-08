# 0002. pgvector instead of an external vector database

Status: Accepted

## Context

Retrieval needs nearest-neighbour search over chunk embeddings, always restricted to one customer's
workspace. The data set per tenant is small (hundreds to a few thousand chunks). The same rows also need
relational data: which document a chunk belongs to, who owns it, deleting a document must delete its chunks.

## Decision

Store the embeddings in the same PostgreSQL database, in a `vector(768)` column of the `Chunk` table, with
an **HNSW cosine index**, using the `pgvector` extension (available on Neon and in the
`pgvector/pgvector:pg16` image used by Docker, Testcontainers and CI). Queries are written in raw SQL in
`VectorRepository` because Prisma cannot set `vector` columns; they always filter on `workspaceId`.

## Consequences

- **Tenant isolation is one `WHERE workspaceId = $1`**, enforced in one repository and covered by an
  integration test, instead of a namespace convention in a second system.
- **Consistency for free:** a document and its chunks change in one transaction (re-indexing swaps chunks
  atomically), and `ON DELETE CASCADE` cleans up.
- One system to run, back up, migrate and secure; the same database in dev, CI and production.
- Cost: vector search shares CPU and memory with the transactional workload. Fine at this scale; if a tenant
  grew to millions of chunks, the `VectorRepository` interface is the seam to move behind.
- The HNSW index is created in a raw-SQL migration (Prisma has no index type for it); an integration test
  fails if it is missing.

## Alternatives considered

- **Pinecone, Qdrant, Weaviate:** better at huge scale and filtering features, but a second service with its
  own auth, sync and failure modes, and consistency between two stores becomes our problem.
- **In-memory index in the API:** impossible on serverless functions that share no memory.
