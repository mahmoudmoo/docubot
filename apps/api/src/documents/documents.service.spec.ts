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

function storedRecord(overrides: Partial<DocumentRecord> = {}): DocumentRecord {
  return {
    id: 'doc-9',
    name: 'faq.txt',
    type: 'TXT',
    status: 'PROCESSING',
    sizeBytes: 4,
    chunkCount: 3,
    error: null,
    createdAt: CREATED_AT,
    ...overrides,
  };
}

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
    delete: jest.fn().mockResolvedValue(true),
    startReindex: jest.fn().mockResolvedValue('started'),
    startReindexReady: jest.fn().mockResolvedValue([]),
    find: jest.fn().mockResolvedValue(storedRecord()),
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

describe('DocumentsService.createText', () => {
  it('stores an FAQ as "Q: …\nA: …" named "FAQ: <question>", queues it and kicks ingestion', async () => {
    const { service, documents, ingestion, trigger } = setup();

    const result = await service.createText('ws-1', {
      question: 'Do you do teeth whitening?',
      answer: 'Yes, from 800 EGP.',
    });

    const [workspaceId, drafts, limit] = documents.createWithinLimit.mock.calls[0] ?? [];
    expect(workspaceId).toBe('ws-1');
    expect(limit).toBe(MAX_DOCUMENTS_PER_WORKSPACE);
    expect(drafts).toEqual([
      {
        name: 'FAQ: Do you do teeth whitening?',
        type: 'TEXT',
        status: 'PROCESSING',
        content: 'Q: Do you do teeth whitening?\nA: Yes, from 800 EGP.',
        sizeBytes: 'Q: Do you do teeth whitening?\nA: Yes, from 800 EGP.'.length,
        error: null,
      },
    ]);
    expect(result).toMatchObject({ id: 'doc-1', type: 'TEXT', status: 'PROCESSING' });
    expect(result).not.toHaveProperty('content');
    expect(ingestion.publish).toHaveBeenCalledWith('doc-1');
    expect(trigger.kick).toHaveBeenCalledWith({ waitForRetries: true });
  });

  it('stores free text as written under its title, and measures bytes not characters', async () => {
    const { service, documents } = setup();
    await service.createText('ws-1', { title: 'ساعات العمل', text: 'من ١٠ صباحاً' });
    const [, drafts] = documents.createWithinLimit.mock.calls[0] ?? [];
    expect(drafts).toEqual([
      expect.objectContaining({
        name: 'ساعات العمل',
        content: 'من ١٠ صباحاً',
        sizeBytes: Buffer.byteLength('من ١٠ صباحاً', 'utf8'),
      }),
    ]);
  });

  it('keeps names unique and strips control characters from the title', async () => {
    const { service, documents } = setup();
    const duplicate = await service.createText('ws-1', { title: 'faq.txt', text: 'abc' });
    expect(duplicate.name).toBe('faq.txt (2)');

    await service.createText('ws-1', { title: 'Line\u0000one\ntwo', text: 'abc' });
    const [, drafts] = documents.createWithinLimit.mock.calls[1] ?? [];
    expect(drafts).toEqual([expect.objectContaining({ name: 'Line one two' })]);
  });

  it('cuts a very long question to the name limit', async () => {
    const { service, documents } = setup();
    await service.createText('ws-1', { question: 'q'.repeat(300), answer: 'abc' });
    const [, drafts] = documents.createWithinLimit.mock.calls[0] ?? [];
    const name = drafts?.[0]?.name ?? '';
    expect(name).toHaveLength(200);
    expect(name.endsWith('…')).toBe(true);
  });

  it('rejects with DOCUMENT_LIMIT_REACHED when the workspace is full', async () => {
    const { service, documents, ingestion } = setup();
    documents.createWithinLimit.mockResolvedValueOnce(null);
    expect(await errorOf(service.createText('ws-1', { title: 'abc', text: 'abc' }))).toEqual({
      status: 409,
      code: 'DOCUMENT_LIMIT_REACHED',
    });
    expect(ingestion.publish).not.toHaveBeenCalled();
  });

  it('answers FAILED / ENQUEUE_FAILED when the job cannot be queued', async () => {
    const { service, documents, ingestion } = setup();
    ingestion.publish.mockRejectedValueOnce(new Error('queue down'));
    const result = await service.createText('ws-1', { title: 'abc', text: 'abc' });
    expect(result).toMatchObject({ status: 'FAILED', error: 'ENQUEUE_FAILED' });
    expect(documents.markFailed).toHaveBeenCalledWith('ws-1', ['doc-1'], 'ENQUEUE_FAILED');
  });
});

describe('DocumentsService.remove', () => {
  it('deletes inside the workspace', async () => {
    const { service, documents } = setup();
    await expect(service.remove('ws-1', 'd1')).resolves.toBeUndefined();
    expect(documents.delete).toHaveBeenCalledWith('ws-1', 'd1');
  });

  it('answers NOT_FOUND for a document outside the workspace', async () => {
    const { service, documents } = setup();
    documents.delete.mockResolvedValueOnce(false);
    expect(await errorOf(service.remove('ws-1', 'other'))).toEqual({
      status: 404,
      code: 'NOT_FOUND',
    });
  });
});

describe('DocumentsService.reindex', () => {
  it('sets PROCESSING, queues the job, starts the drain and answers the document', async () => {
    const { service, documents, ingestion, trigger } = setup();
    const result = await service.reindex('ws-1', 'doc-9');
    expect(documents.startReindex).toHaveBeenCalledWith('ws-1', 'doc-9');
    expect(documents.find).toHaveBeenCalledWith('ws-1', 'doc-9');
    expect(ingestion.publish).toHaveBeenCalledWith('doc-9');
    expect(trigger.kick).toHaveBeenCalledWith({ waitForRetries: true });
    expect(result).toMatchObject({ id: 'doc-9', status: 'PROCESSING' });
  });

  it('answers 409 when the document is already PROCESSING and queues nothing', async () => {
    const { service, documents, ingestion } = setup();
    documents.startReindex.mockResolvedValueOnce('busy');
    expect(await errorOf(service.reindex('ws-1', 'doc-9'))).toEqual({
      status: 409,
      code: 'CONFLICT',
    });
    expect(ingestion.publish).not.toHaveBeenCalled();
  });

  it('answers 404 for a document outside the workspace', async () => {
    const { service, documents } = setup();
    documents.startReindex.mockResolvedValueOnce('missing');
    expect(await errorOf(service.reindex('ws-1', 'x'))).toEqual({ status: 404, code: 'NOT_FOUND' });
  });

  it('answers 404 when the document vanished right after it was flipped', async () => {
    const { service, documents } = setup();
    documents.find.mockResolvedValueOnce(null);
    expect(await errorOf(service.reindex('ws-1', 'doc-9'))).toEqual({
      status: 404,
      code: 'NOT_FOUND',
    });
  });

  it('marks the document FAILED when the job cannot be queued', async () => {
    const { service, documents, ingestion } = setup();
    ingestion.publish.mockRejectedValueOnce(new Error('queue down'));
    const result = await service.reindex('ws-1', 'doc-9');
    expect(result).toMatchObject({ status: 'FAILED', error: 'ENQUEUE_FAILED' });
    expect(documents.markFailed).toHaveBeenCalledWith('ws-1', ['doc-9'], 'ENQUEUE_FAILED');
  });
});

describe('DocumentsService.reindexAll', () => {
  it('queues every document it moved from READY, newest first, and starts the drain', async () => {
    const { service, documents, ingestion, trigger } = setup();
    documents.startReindexReady.mockResolvedValueOnce([
      storedRecord({ id: 'old', createdAt: new Date('2026-12-01T10:00:00.000Z') }),
      storedRecord({ id: 'new', createdAt: new Date('2026-12-03T10:00:00.000Z') }),
    ]);

    const result = await service.reindexAll('ws-1');

    expect(documents.startReindexReady).toHaveBeenCalledWith('ws-1');
    expect(ingestion.publish.mock.calls).toEqual([['new'], ['old']]);
    expect(trigger.kick).toHaveBeenCalledWith({ waitForRetries: true });
    expect(result.map(({ id, status }) => ({ id, status }))).toEqual([
      { id: 'new', status: 'PROCESSING' },
      { id: 'old', status: 'PROCESSING' },
    ]);
    expect(result[0]?.createdAt).toBe('2026-12-03T10:00:00.000Z');
  });

  it('answers an empty list and queues nothing when no document is READY', async () => {
    const { service, ingestion, trigger } = setup();

    expect(await service.reindexAll('ws-1')).toEqual([]);
    expect(ingestion.publish).not.toHaveBeenCalled();
    expect(trigger.kick).not.toHaveBeenCalled();
  });

  it('marks a document FAILED when its job cannot be queued, and still queues the rest', async () => {
    const { service, documents, ingestion } = setup();
    documents.startReindexReady.mockResolvedValueOnce([
      storedRecord({ id: 'a' }),
      storedRecord({ id: 'b' }),
    ]);
    ingestion.publish.mockRejectedValueOnce(new Error('queue down'));

    const result = await service.reindexAll('ws-1');

    expect(result.map(({ id, status }) => ({ id, status }))).toEqual([
      { id: 'a', status: 'FAILED' },
      { id: 'b', status: 'PROCESSING' },
    ]);
    expect(documents.markFailed).toHaveBeenCalledWith('ws-1', ['a'], 'ENQUEUE_FAILED');
  });
});
