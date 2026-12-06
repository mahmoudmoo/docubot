import { HttpException } from '@nestjs/common';

import { MAX_DOCUMENTS_PER_WORKSPACE } from '@docubot/shared';

import { DocumentsService } from './documents.service';

import type { IngestionPublisher } from '../ingestion/ingestion.publisher';
import type { IngestionTrigger } from '../ingestion/ingestion.trigger';
import type { DocumentRecord, DocumentsRepository, NewDocument } from './documents.repository';
import type { ExtractionResult, TextExtractor } from './extraction/text-extractor';
import type { IncomingFile } from './upload/file-validator';

const CREATED_AT = new Date('2026-12-02T10:00:00.000Z');

const txt = (originalname: string, text = 'Opening hours: 10 AM'): IncomingFile => {
  const buffer = Buffer.from(text, 'utf8');
  return { originalname, mimetype: 'text/plain', size: buffer.length, buffer };
};

function setup(options: { count?: number; extraction?: ExtractionResult } = {}) {
  let sequence = 0;
  const documents = {
    count: jest.fn().mockResolvedValue(options.count ?? 0),
    list: jest.fn().mockResolvedValue([]),
    createWithinLimit: jest.fn(
      (
        _workspaceId: string,
        drafts: NewDocument[],
        _limit: number,
        resolveNames: (existing: string[]) => string[],
      ): Promise<DocumentRecord[] | null> => {
        const names = resolveNames(['faq.txt']);
        return Promise.resolve(
          drafts.map((draft, index) => ({
            id: `doc-${++sequence}`,
            name: names.at(index) ?? draft.name,
            type: draft.type,
            status: draft.status,
            sizeBytes: draft.sizeBytes,
            chunkCount: 0,
            error: draft.error,
            createdAt: CREATED_AT,
          })),
        );
      },
    ),
    markFailed: jest.fn().mockResolvedValue(undefined),
  };
  const extractor = {
    extract: jest.fn().mockResolvedValue(options.extraction ?? { ok: true, text: 'text' }),
  };
  const ingestion = { publish: jest.fn().mockResolvedValue(undefined) };
  const trigger = { kick: jest.fn() };
  const service = new DocumentsService(
    documents as unknown as DocumentsRepository,
    extractor as unknown as TextExtractor,
    ingestion as unknown as IngestionPublisher,
    trigger as unknown as IngestionTrigger,
  );
  return { service, documents, extractor, ingestion, trigger };
}

async function errorOf(promise: Promise<unknown>): Promise<{ status: number; code: string }> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof HttpException) {
      return { status: error.getStatus(), code: (error.getResponse() as { code: string }).code };
    }
    throw error;
  }
  throw new Error('expected a rejection');
}

describe('DocumentsService.upload', () => {
  it('stores readable files as PROCESSING, de-duplicates names and queues ingestion', async () => {
    const { service, documents, extractor, ingestion, trigger } = setup();

    const result = await service.upload('ws-1', [txt('faq.txt'), txt('../notes.md')]);

    expect(extractor.extract).toHaveBeenCalledWith('TXT', expect.any(Buffer));
    expect(extractor.extract).toHaveBeenCalledWith('MD', expect.any(Buffer));
    const [workspaceId, drafts, limit] = documents.createWithinLimit.mock.calls[0] ?? [];
    expect(workspaceId).toBe('ws-1');
    expect(limit).toBe(MAX_DOCUMENTS_PER_WORKSPACE);
    expect(drafts).toEqual([
      expect.objectContaining({ name: 'faq.txt', content: 'text', status: 'PROCESSING' }),
      expect.objectContaining({ name: 'notes.md', type: 'MD' }),
    ]);
    expect(result.map((doc) => doc.name)).toEqual(['faq (2).txt', 'notes.md']);
    expect(result[0]).toEqual({
      id: 'doc-1',
      name: 'faq (2).txt',
      type: 'TXT',
      status: 'PROCESSING',
      sizeBytes: 20,
      chunkCount: 0,
      error: null,
      createdAt: CREATED_AT.toISOString(),
    });
    expect(result[0]).not.toHaveProperty('content');
    expect(ingestion.publish.mock.calls).toEqual([['doc-1'], ['doc-2']]);
    // Processing starts right away in the background, once for the whole batch.
    expect(trigger.kick).toHaveBeenCalledTimes(1);
    expect(trigger.kick).toHaveBeenCalledWith({ waitForRetries: true });
  });

  it('stores an unreadable file as FAILED with the reason and does not queue it', async () => {
    const { service, documents, ingestion, trigger } = setup({
      extraction: { ok: false, error: 'NO_TEXT_FOUND' },
    });

    const [doc] = await service.upload('ws-1', [txt('scan.txt')]);

    expect(documents.createWithinLimit.mock.calls[0]?.[1]).toEqual([
      expect.objectContaining({ status: 'FAILED', content: '', error: 'NO_TEXT_FOUND' }),
    ]);
    expect(doc).toMatchObject({ status: 'FAILED', error: 'NO_TEXT_FOUND' });
    expect(ingestion.publish).not.toHaveBeenCalled();
    expect(trigger.kick).not.toHaveBeenCalled();
  });

  it('marks a document FAILED when its ingestion job cannot be queued', async () => {
    const { service, documents, ingestion } = setup();
    ingestion.publish.mockRejectedValueOnce(new Error('queue down'));

    const result = await service.upload('ws-1', [txt('a.txt'), txt('b.txt')]);

    expect(documents.markFailed).toHaveBeenCalledWith('ws-1', ['doc-1'], 'ENQUEUE_FAILED');
    expect(result.map((doc) => [doc.status, doc.error])).toEqual([
      ['FAILED', 'ENQUEUE_FAILED'],
      ['PROCESSING', null],
    ]);
  });

  it('rejects a request without files, or a files value that is not an array', async () => {
    const { service } = setup();
    await expect(errorOf(service.upload('ws-1', 'files'))).resolves.toEqual({
      status: 400,
      code: 'VALIDATION_ERROR',
    });
    await expect(errorOf(service.upload('ws-1', []))).resolves.toEqual({
      status: 400,
      code: 'VALIDATION_ERROR',
    });
  });

  it('ignores entries that are not files', async () => {
    const { service } = setup();
    await expect(
      errorOf(service.upload('ws-1', [{ originalname: 'x.txt' }, null, 'faq.txt'])),
    ).resolves.toEqual({ status: 400, code: 'VALIDATION_ERROR' });
  });

  it('rejects more than 5 files', async () => {
    const { service } = setup();
    const files = Array.from({ length: 6 }, (_, i) => txt(`f${i}.txt`));
    await expect(errorOf(service.upload('ws-1', files))).resolves.toEqual({
      status: 400,
      code: 'TOO_MANY_FILES',
    });
  });

  it('rejects the whole batch when one file is invalid, before extracting anything', async () => {
    const { service, extractor, documents } = setup();
    const fake = { ...txt('virus.pdf'), mimetype: 'application/pdf' };
    await expect(errorOf(service.upload('ws-1', [txt('ok.txt'), fake]))).resolves.toEqual({
      status: 415,
      code: 'UNSUPPORTED_FILE_TYPE',
    });
    expect(extractor.extract).not.toHaveBeenCalled();
    expect(documents.createWithinLimit).not.toHaveBeenCalled();
  });

  it('rejects early when the workspace is already at its quota', async () => {
    const { service, extractor } = setup({ count: MAX_DOCUMENTS_PER_WORKSPACE - 1 });
    await expect(errorOf(service.upload('ws-1', [txt('a.txt'), txt('b.txt')]))).resolves.toEqual({
      status: 409,
      code: 'DOCUMENT_LIMIT_REACHED',
    });
    expect(extractor.extract).not.toHaveBeenCalled();
  });

  it('rejects when a concurrent upload filled the quota in between', async () => {
    const { service, documents } = setup();
    documents.createWithinLimit.mockResolvedValueOnce(null);
    await expect(errorOf(service.upload('ws-1', [txt('a.txt')]))).resolves.toEqual({
      status: 409,
      code: 'DOCUMENT_LIMIT_REACHED',
    });
  });
});

describe('DocumentsService.list', () => {
  it('lists the workspace documents with ISO dates and passes the status filter', async () => {
    const { service, documents } = setup();
    documents.list.mockResolvedValue([
      {
        id: 'd1',
        name: 'faq.txt',
        type: 'TXT',
        status: 'READY',
        sizeBytes: 3,
        chunkCount: 4,
        error: null,
        createdAt: CREATED_AT,
      },
    ]);

    await expect(service.list('ws-1', { status: 'READY' })).resolves.toEqual([
      expect.objectContaining({ id: 'd1', createdAt: '2026-12-02T10:00:00.000Z' }),
    ]);
    expect(documents.list).toHaveBeenCalledWith('ws-1', 'READY');
  });

  it('kicks background ingestion only while a listed document is PROCESSING', async () => {
    const { service, documents, trigger } = setup();
    const doc = (status: 'READY' | 'PROCESSING') => ({
      id: status,
      name: 'faq.txt',
      type: 'TXT',
      status,
      sizeBytes: 3,
      chunkCount: 0,
      error: null,
      createdAt: CREATED_AT,
    });

    documents.list.mockResolvedValueOnce([doc('READY')]);
    await service.list('ws-1', {});
    expect(trigger.kick).not.toHaveBeenCalled();

    documents.list.mockResolvedValueOnce([doc('READY'), doc('PROCESSING')]);
    await service.list('ws-1', {});
    expect(trigger.kick).toHaveBeenCalledWith();
  });
});
