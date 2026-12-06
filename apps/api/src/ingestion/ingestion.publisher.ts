import { Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';

import { type JobOptions, JOB_QUEUE, type JobQueue } from '../queue/job-queue';

/** Queue name of the job that chunks and embeds a document. */
export const INGEST_DOCUMENT_JOB = 'ingest-document';

/** Payload of {@link INGEST_DOCUMENT_JOB}. Only the id: the worker reloads the row itself. */
export const IngestDocumentJobSchema = z.object({ documentId: z.string().min(1).max(64) });
export type IngestDocumentJob = z.infer<typeof IngestDocumentJobSchema>;

/**
 * Retry policy of {@link INGEST_DOCUMENT_JOB}: 3 retries after the first attempt, ~10 s → 20 s →
 * 40 s apart (exponential backoff with jitter, capped at 2 min). The Gemini provider already
 * retries quick 429s inside one attempt; these slower retries outlast a per-minute quota.
 * `expireInSeconds` exceeds the per-attempt timeout (IngestionWorker), so a job is only expired
 * when its invocation really died.
 */
export const INGEST_JOB_OPTIONS = {
  retryLimit: 3,
  retryDelay: 10,
  retryBackoff: true,
  retryDelayMax: 120,
  expireInSeconds: 120,
} as const satisfies JobOptions;

/**
 * Hands a stored document to the ingestion pipeline. The payload carries no text and no tenant
 * data, so a job can never carry content the worker would trust over the database row.
 */
@Injectable()
export class IngestionPublisher {
  constructor(@Inject(JOB_QUEUE) private readonly queue: JobQueue) {}

  /** @throws when the queue is unreachable (the caller marks the document FAILED). */
  async publish(documentId: string): Promise<void> {
    const payload: IngestDocumentJob = { documentId };
    await this.queue.send(INGEST_DOCUMENT_JOB, { ...payload }, INGEST_JOB_OPTIONS);
  }
}
