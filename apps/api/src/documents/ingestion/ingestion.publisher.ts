import { Inject, Injectable } from '@nestjs/common';

import { JOB_QUEUE, type JobQueue } from '../../queue/job-queue';

/** Queue name of the job that chunks and embeds a document (worker: DOC-11). */
export const INGEST_DOCUMENT_JOB = 'ingest-document';

/** Payload of {@link INGEST_DOCUMENT_JOB}. Only the id: the worker reloads the row itself. */
export interface IngestDocumentJob {
  documentId: string;
}

/**
 * Hands a stored document to the ingestion pipeline. The seam between upload (DOC-10) and
 * chunking/embedding (DOC-11): the payload carries no text and no tenant data, so a job can
 * never carry content the worker would trust over the database row.
 */
@Injectable()
export class IngestionPublisher {
  constructor(@Inject(JOB_QUEUE) private readonly queue: JobQueue) {}

  /** @throws when the queue is unreachable (the caller marks the document FAILED). */
  async publish(documentId: string): Promise<void> {
    const payload: IngestDocumentJob = { documentId };
    await this.queue.send(INGEST_DOCUMENT_JOB, { ...payload });
  }
}
