import { Inject, Injectable, Logger } from '@nestjs/common';

import { DocumentErrorCode } from '@docubot/shared';

import { EMBEDDING_PROVIDER } from '../ai/ai.providers';
import { EmbeddingError, type EmbeddingProvider } from '../ai/embedding-provider';
import { chunkText } from './chunker';
import { IngestionRepository } from './ingestion.repository';

/** Why one ingestion attempt failed, and whether another attempt can help. */
export class IngestionFailure extends Error {
  constructor(
    readonly code: DocumentErrorCode,
    readonly retryable: boolean,
    options?: ErrorOptions,
  ) {
    super(`Ingestion failed: ${code}`, options);
    this.name = 'IngestionFailure';
  }
}

export type IngestOutcome =
  | { status: 'ready'; chunkCount: number }
  | { status: 'failed'; error: DocumentErrorCode }
  | { status: 'skipped' };

export interface IngestAttempt {
  /** Aborts the attempt when its time is up. */
  signal: AbortSignal;
  /** No retry follows this attempt: a failure must end in `FAILED`. */
  finalAttempt: boolean;
}

function isTimeout(error: unknown, signal: AbortSignal): boolean {
  // DOMException (TimeoutError/AbortError) is not always an `Error` instance across realms.
  const name = (error as { name?: unknown } | null)?.name;
  return signal.aborted || name === 'TimeoutError' || name === 'AbortError';
}

/** Maps any error to a safe, stable code; the original error is kept only as `cause`. */
export function classifyIngestionError(error: unknown, signal: AbortSignal): IngestionFailure {
  if (error instanceof IngestionFailure) {
    return error;
  }
  if (isTimeout(error, signal)) {
    return new IngestionFailure(DocumentErrorCode.TIMEOUT, true, { cause: error });
  }
  if (error instanceof EmbeddingError) {
    return new IngestionFailure(DocumentErrorCode.EMBEDDING_FAILED, error.retryable, {
      cause: error,
    });
  }
  return new IngestionFailure(DocumentErrorCode.INGESTION_FAILED, true, { cause: error });
}

/**
 * The `ingest-document` job handler: chunk a document's text, embed the chunks and store them
 * with pgvector, then mark the document `READY` (or `FAILED` with a safe code).
 *
 * Idempotent: a document that is not `PROCESSING` is skipped, and chunks are replaced (never
 * appended) in one transaction, so retries and re-indexing (DOC-12) are safe to run again.
 * Logs carry ids, counts, timings and the provider name — never document text (Standards §10).
 */
@Injectable()
export class IngestionService {
  private readonly logger = new Logger(IngestionService.name);

  constructor(
    private readonly repository: IngestionRepository,
    @Inject(EMBEDDING_PROVIDER) private readonly embedder: EmbeddingProvider,
  ) {}

  /**
   * Runs one attempt for `documentId`.
   *
   * @returns the outcome; a non-final, retryable failure is thrown instead so the queue retries.
   * @throws IngestionFailure (retryable, and `attempt.finalAttempt` is false).
   */
  async ingest(documentId: string, attempt: IngestAttempt): Promise<IngestOutcome> {
    const startedAt = Date.now();
    const document = await this.repository.findDocument(documentId);
    if (document?.status !== 'PROCESSING') {
      this.logger.log({ documentId, status: document?.status ?? 'MISSING' }, 'Ingestion skipped');
      return { status: 'skipped' };
    }
    const context = { documentId, workspaceId: document.workspaceId, provider: this.embedder.name };

    try {
      const chunks = chunkText(document.content, { markdown: document.type === 'MD' });
      if (chunks.length === 0) {
        throw new IngestionFailure(DocumentErrorCode.NO_TEXT_FOUND, false);
      }
      const embeddings = await this.embedder.embed(
        chunks.map(({ content }) => content),
        { task: 'document', signal: attempt.signal },
      );
      const embedded = chunks.map((chunk, i) => {
        const embedding = embeddings.at(i);
        if (embedding?.length !== this.embedder.dimensions) {
          throw new IngestionFailure(DocumentErrorCode.EMBEDDING_FAILED, false);
        }
        return { ...chunk, embedding };
      });
      if (!(await this.repository.replaceChunks(document, embedded))) {
        this.logger.log(context, 'Ingestion result discarded: document changed meanwhile');
        return { status: 'skipped' };
      }
      this.logger.log(
        { ...context, chunkCount: embedded.length, durationMs: Date.now() - startedAt },
        'Document ingested',
      );
      return { status: 'ready', chunkCount: embedded.length };
    } catch (error) {
      const failure = classifyIngestionError(error, attempt.signal);
      const details = {
        ...context,
        error: failure.code,
        // Only our own provider messages are logged: a database error message could quote the
        // statement's values, i.e. document text.
        cause: failure.cause instanceof EmbeddingError ? failure.cause.message : undefined,
        causeType: failure.cause instanceof Error ? failure.cause.name : undefined,
        durationMs: Date.now() - startedAt,
      };
      if (failure.retryable && !attempt.finalAttempt) {
        this.logger.warn(details, 'Ingestion attempt failed; will retry');
        throw failure;
      }
      await this.repository.markFailed(document, failure.code);
      this.logger.error(details, 'Ingestion failed');
      return { status: 'failed', error: failure.code };
    }
  }
}
