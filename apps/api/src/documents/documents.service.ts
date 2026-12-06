import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import {
  type CreateTextDocument,
  type Document,
  DocumentErrorCode,
  ErrorCode,
  type ListDocumentsQuery,
  MAX_DOCUMENTS_PER_WORKSPACE,
  MAX_FILES_PER_UPLOAD,
} from '@docubot/shared';

import { IngestionPublisher } from '../ingestion/ingestion.publisher';
import { IngestionTrigger } from '../ingestion/ingestion.trigger';
import { type DocumentRecord, DocumentsRepository, type NewDocument } from './documents.repository';
import { TextExtractor } from './extraction/text-extractor';
import { buildTextDocument } from './text-entry';
import { sanitizeFileName, uniqueFileName } from './upload/file-name';
import { type IncomingFile, isIncomingFile, validateUpload } from './upload/file-validator';

function toDocument(record: DocumentRecord): Document {
  return { ...record, createdAt: record.createdAt.toISOString() };
}

function limitReached(): ConflictException {
  return new ConflictException({
    code: ErrorCode.DOCUMENT_LIMIT_REACHED,
    message: `A workspace can hold at most ${MAX_DOCUMENTS_PER_WORKSPACE} documents`,
  });
}

function notFound(): NotFoundException {
  return new NotFoundException({ code: ErrorCode.NOT_FOUND, message: 'Document not found' });
}

/**
 * The knowledge base's documents: upload (validate → extract text → store → queue ingestion),
 * typed-in text/FAQ entries, listing, deleting and re-indexing. The workspace id always comes from the authenticated principal (Standards §10).
 */
@Injectable()
export class DocumentsService {
  private readonly logger = new Logger(DocumentsService.name);

  constructor(
    private readonly documents: DocumentsRepository,
    private readonly extractor: TextExtractor,
    private readonly ingestion: IngestionPublisher,
    private readonly trigger: IngestionTrigger,
  ) {}

  /**
   * Documents of the workspace, newest first, optionally filtered by status.
   *
   * While any listed document is still `PROCESSING` the dashboard polls this endpoint, so it
   * also kicks a background ingestion drain: that is how retries scheduled with backoff run
   * without a worker process (docs/ARCHITECTURE.md → Ingestion).
   */
  async list(workspaceId: string, query: ListDocumentsQuery): Promise<Document[]> {
    const documents = await this.documents.list(workspaceId, query.status);
    if (documents.some((document) => document.status === 'PROCESSING')) {
      this.trigger.kick();
    }
    return documents.map(toDocument);
  }

  /**
   * Stores uploaded files as documents.
   *
   * The batch is all-or-nothing for request errors: one invalid file rejects the whole request
   * before anything is stored, so the owner never ends up with half an upload. A file that is
   * valid but has no extractable text (scanned PDF) or cannot be parsed is stored as `FAILED`
   * with the reason, so the owner sees what happened to it. Readable files are stored as
   * `PROCESSING`, queued for ingestion and processed in the background right after the
   * response. The uploaded bytes are never stored.
   *
   * @throws BadRequestException `VALIDATION_ERROR` without files, `TOO_MANY_FILES` above the limit.
   * @throws PayloadTooLargeException / UnsupportedMediaTypeException from the file validator.
   * @throws ConflictException `DOCUMENT_LIMIT_REACHED` when the workspace would exceed its quota.
   */
  async upload(workspaceId: string, uploaded: unknown): Promise<Document[]> {
    // Threat: parameter tampering. Only an array of real files (as Multer builds it) is accepted,
    // so a string or object smuggled in by a misconfigured parser is never treated as files.
    const files: IncomingFile[] = Array.isArray(uploaded) ? uploaded.filter(isIncomingFile) : [];
    if (files.length === 0) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Attach at least one file in the "files" field',
      });
    }
    if (files.length > MAX_FILES_PER_UPLOAD) {
      throw new BadRequestException({
        code: ErrorCode.TOO_MANY_FILES,
        message: `Upload at most ${MAX_FILES_PER_UPLOAD} files at a time`,
      });
    }

    const validated = files.map((file) => ({ file, type: validateUpload(file) }));
    // Cheap early answer before spending time on extraction; re-checked atomically on insert.
    if ((await this.documents.count(workspaceId)) + files.length > MAX_DOCUMENTS_PER_WORKSPACE) {
      throw limitReached();
    }

    const drafts: NewDocument[] = [];
    // One file at a time keeps peak memory at one parsed document.
    for (const { file, type } of validated) {
      const result = await this.extractor.extract(type, file.buffer);
      drafts.push({
        name: sanitizeFileName(file.originalname),
        type,
        status: result.ok ? 'PROCESSING' : 'FAILED',
        content: result.text ?? '',
        sizeBytes: file.size,
        error: result.error ?? null,
      });
    }

    const created = await this.documents.createWithinLimit(
      workspaceId,
      drafts,
      MAX_DOCUMENTS_PER_WORKSPACE,
      (existingNames) => {
        const taken = new Set(existingNames.map((name) => name.toLowerCase()));
        return drafts.map((draft) => uniqueFileName(draft.name, taken));
      },
    );
    if (!created) {
      throw limitReached();
    }

    return (await this.queueIngestion(workspaceId, created)).map(toDocument);
  }

  /**
   * Stores a typed-in FAQ or free-text entry as a `TEXT` document and queues its ingestion, the
   * same path an uploaded file takes (so it turns `READY` in the background).
   *
   * @throws ConflictException `DOCUMENT_LIMIT_REACHED` when the workspace is at its quota.
   */
  async createText(workspaceId: string, entry: CreateTextDocument): Promise<Document> {
    const draft = buildTextDocument(entry);
    const stored = await this.documents.createWithinLimit(
      workspaceId,
      [draft],
      MAX_DOCUMENTS_PER_WORKSPACE,
      (existingNames) => {
        const taken = new Set(existingNames.map((name) => name.toLowerCase()));
        return [uniqueFileName(draft.name, taken, { hasExtension: false })];
      },
    );
    const [created] = stored ?? [];
    if (!created) {
      throw limitReached();
    }
    const [queued] = await this.queueIngestion(workspaceId, [created]);
    return toDocument(queued ?? created);
  }

  /**
   * Deletes a source; its chunks are removed with it, so the bot stops using it at once.
   *
   * @throws NotFoundException when the document is not in this workspace.
   */
  async remove(workspaceId: string, id: string): Promise<void> {
    if (!(await this.documents.delete(workspaceId, id))) {
      throw notFound();
    }
  }

  /**
   * Re-runs ingestion for a source: back to `PROCESSING`, job queued, drain started. The
   * previous chunks keep serving until the new ones replace them (the handler is idempotent).
   *
   * @throws NotFoundException when the document is not in this workspace.
   * @throws ConflictException `CONFLICT` when it is already `PROCESSING`.
   */
  async reindex(workspaceId: string, id: string): Promise<Document> {
    const outcome = await this.documents.startReindex(workspaceId, id);
    if (outcome === 'missing') {
      throw notFound();
    }
    if (outcome === 'busy') {
      throw new ConflictException({
        code: ErrorCode.CONFLICT,
        message: 'This document is already being processed',
      });
    }
    const document = await this.documents.find(workspaceId, id);
    if (!document) {
      // Deleted between the two statements.
      throw notFound();
    }
    const [queued] = await this.queueIngestion(workspaceId, [document]);
    return toDocument(queued ?? document);
  }

  /**
   * Re-indexes every `READY` document of the workspace at once — the way to move a whole
   * knowledge base to new chunking rules (DOC-27). The old chunks keep answering until each
   * document's new ones replace them.
   *
   * @returns the documents queued again (empty when none was `READY`), newest first.
   */
  async reindexAll(workspaceId: string): Promise<Document[]> {
    const started = await this.documents.startReindexReady(workspaceId);
    started.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    const queued = await this.queueIngestion(workspaceId, started);
    this.logger.log({ workspaceId, count: queued.length }, 'Re-indexing all ready documents');
    return queued.map(toDocument);
  }

  /**
   * Queues every `PROCESSING` document. A document whose job cannot be queued is marked
   * `FAILED` (`ENQUEUE_FAILED`) rather than left `PROCESSING` forever with nothing to finish it.
   */
  private async queueIngestion(
    workspaceId: string,
    created: DocumentRecord[],
  ): Promise<DocumentRecord[]> {
    const failed: string[] = [];
    let queued = 0;
    for (const document of created) {
      if (document.status !== 'PROCESSING') {
        continue;
      }
      try {
        await this.ingestion.publish(document.id);
        queued++;
      } catch (error) {
        this.logger.error({ err: error, documentId: document.id }, 'Could not queue ingestion');
        failed.push(document.id);
      }
    }
    if (queued > 0) {
      // Retries are waited for in this invocation too: the owner is watching the upload.
      this.trigger.kick({ waitForRetries: true });
    }
    if (failed.length === 0) {
      return created;
    }

    await this.documents.markFailed(workspaceId, failed, DocumentErrorCode.ENQUEUE_FAILED);
    return created.map((document) =>
      failed.includes(document.id)
        ? { ...document, status: 'FAILED', error: DocumentErrorCode.ENQUEUE_FAILED }
        : document,
    );
  }
}
