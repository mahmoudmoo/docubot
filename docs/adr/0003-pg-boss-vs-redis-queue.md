# 0003. pg-boss (Postgres) instead of a Redis queue

Status: Accepted

## Context

Embedding a document takes seconds and can fail (rate limits, timeouts), so the upload request must return
at once and the work must be retried with backoff. Production runs on Vercel serverless functions: there is
no long-running process to host a worker, and the hobby-tier cron runs at most once a day. The project also
targets a free-tier-only footprint.

## Decision

Use **pg-boss**, a job queue stored in the existing Postgres database. Jobs are claimed with
`FOR UPDATE SKIP LOCKED`, retried with exponential backoff, and expire if an invocation dies mid-job.

Because there is no worker process, the queue is **drained on demand** (`IngestionWorker.drain()`): inside
the upload request after the response is sent (`waitUntil`), while the dashboard polls a still-processing
document list, and from a daily Vercel Cron as a safety net. Documents stuck in `PROCESSING` for more than
15 minutes are failed with `TIMEOUT`, so none stay pending forever. See
[ARCHITECTURE.md](../ARCHITECTURE.md#ingestion).

## Consequences

- No Redis to provision, pay for or secure; jobs can be inspected with SQL; enqueueing can happen in the
  same transaction as the data it relates to.
- Several function instances can drain concurrently without double-processing.
- Throughput is bounded by function limits (2 parallel jobs, 270 s budget per drain). Right for documents
  of at most 10 MB and a handful per upload; a heavy crawler (roadmap) would justify a real worker.
- Latency after an upload depends on an invocation staying alive; the polling and the cron cover the gaps.

## Alternatives considered

- **BullMQ + Redis:** the standard choice with a long-running worker, but needs Redis hosting (a card on
  most free tiers) and a worker process Vercel cannot run.
- **Vercel Queues / external queue SaaS:** another vendor and another failure mode for a small workload.
- **Do the work inside the request:** large uploads would hit timeouts and lose retries.
