import { Logger } from '@nestjs/common';

import { EMBEDDING_DIMENSIONS, EmbeddingError } from '../ai/embedding-provider';
import { FAKE_EMBEDDING_FAILURE_MARKER, FakeAiProvider } from '../ai/fake-ai.provider';
import { classifyIngestionError, IngestionFailure, IngestionService } from './ingestion.service';

import type {
  DocumentRef,
  EmbeddedChunk,
  IngestionDocument,
  IngestionRepository,
} from './ingestion.repository';

const DOC: IngestionDocument = {
  id: 'doc-1',
  workspaceId: 'ws-1',
  type: 'TXT',
  status: 'PROCESSING',
  content: 'We are open Saturday to Thursday.\n\nCleaning costs 500 EGP.',
};

function setup(document: IngestionDocument | null = DOC) {
  const repository = {
    findDocument: jest.fn().mockResolvedValue(document),
    replaceChunks: jest
      .fn<Promise<boolean>, [DocumentRef, EmbeddedChunk[]]>()
      .mockResolvedValue(true),
    markFailed: jest.fn().mockResolvedValue(true),
  };
  const embedder = new FakeAiProvider();
  const service = new IngestionService(repository as unknown as IngestionRepository, embedder);
  return { service, repository, embedder };
}

const attempt = (finalAttempt = false) => ({
  signal: new AbortController().signal,
  finalAttempt,
});

describe('IngestionService.ingest', () => {
  let logs: jest.SpyInstance[];

  beforeEach(() => {
    logs = (['log', 'warn', 'error'] as const).map((level) =>
      jest.spyOn(Logger.prototype, level).mockImplementation(() => undefined),
    );
  });

  afterEach(() => {
    for (const spy of logs) {
      spy.mockRestore();
    }
  });

  it('chunks, embeds and stores the document, then reports READY with the chunk count', async () => {
    const { service, repository } = setup();
    const embed = jest.spyOn(FakeAiProvider.prototype, 'embed');

    await expect(service.ingest('doc-1', attempt())).resolves.toEqual({
      status: 'ready',
      chunkCount: 1,
    });

    expect(embed).toHaveBeenCalledWith([DOC.content], {
      task: 'document',
      signal: expect.any(AbortSignal) as unknown,
    });
    const [ref, chunks] = repository.replaceChunks.mock.calls[0] as [
      typeof DOC,
      { index: number; content: string; tokenCount: number; embedding: number[] }[],
    ];
    expect(ref).toMatchObject({ id: 'doc-1', workspaceId: 'ws-1' });
    expect(chunks).toEqual([
      {
        index: 0,
        content: DOC.content,
        tokenCount: Math.ceil(DOC.content.length / 4),
        embedding: expect.any(Array) as unknown,
      },
    ]);
    expect(chunks[0]?.embedding).toHaveLength(EMBEDDING_DIMENSIONS);
    embed.mockRestore();
  });

  it('logs ids, counts, duration and provider but never the document text', async () => {
    const { service } = setup();

    await service.ingest('doc-1', attempt());

    const logged = JSON.stringify(logs.map((spy) => spy.mock.calls as unknown));
    expect(logged).toContain('"chunkCount":1');
    expect(logged).toContain('"provider":"fake"');
    expect(logged).toContain('"durationMs"');
    expect(logged).not.toContain('Cleaning costs');
  });

  it('prefixes Markdown chunks with their heading', async () => {
    const { service, repository } = setup({
      ...DOC,
      type: 'MD',
      content: '# Prices\n\nCleaning costs 500 EGP, whitening costs 2000 EGP.',
    });

    await service.ingest('doc-1', attempt());

    const chunks = repository.replaceChunks.mock.calls[0]?.[1] as { content: string }[];
    expect(chunks[0]?.content.startsWith('# Prices\n\n')).toBe(true);
  });

  it.each([
    ['missing', null],
    ['already READY', { ...DOC, status: 'READY' as const }],
    ['FAILED', { ...DOC, status: 'FAILED' as const }],
  ])('skips a %s document without touching it', async (_label, document) => {
    const { service, repository } = setup(document);

    await expect(service.ingest('doc-1', attempt())).resolves.toEqual({ status: 'skipped' });
    expect(repository.replaceChunks).not.toHaveBeenCalled();
    expect(repository.markFailed).not.toHaveBeenCalled();
  });

  it('is idempotent: a re-run replaces the chunks instead of adding more', async () => {
    const { service, repository } = setup();

    await service.ingest('doc-1', attempt());
    await service.ingest('doc-1', attempt());

    const [first, second] = repository.replaceChunks.mock.calls.map(([, chunks]) => chunks);
    expect(second).toEqual(first);
  });

  it('reports skipped when the document changed while it was being embedded', async () => {
    const { service, repository } = setup();
    repository.replaceChunks.mockResolvedValue(false);

    await expect(service.ingest('doc-1', attempt())).resolves.toEqual({ status: 'skipped' });
  });

  it('marks FAILED / EMBEDDING_FAILED at once when the provider rejects the request', async () => {
    const { service, repository } = setup({
      ...DOC,
      content: `Prices ${FAKE_EMBEDDING_FAILURE_MARKER} and more text here.`,
    });

    await expect(service.ingest('doc-1', attempt())).resolves.toEqual({
      status: 'failed',
      error: 'EMBEDDING_FAILED',
    });
    expect(repository.markFailed).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'doc-1', workspaceId: 'ws-1' }),
      'EMBEDDING_FAILED',
    );
  });

  it('throws a retryable failure (no status change) before the final attempt', async () => {
    const { service, repository, embedder } = setup();
    jest.spyOn(embedder, 'embed').mockRejectedValue(new EmbeddingError('HTTP 429', true));

    await expect(service.ingest('doc-1', attempt(false))).rejects.toMatchObject({
      code: 'EMBEDDING_FAILED',
      retryable: true,
    });
    expect(repository.markFailed).not.toHaveBeenCalled();
  });

  it('marks FAILED on the final attempt even when the error is retryable', async () => {
    const { service, repository, embedder } = setup();
    jest.spyOn(embedder, 'embed').mockRejectedValue(new EmbeddingError('HTTP 429', true));

    await expect(service.ingest('doc-1', attempt(true))).resolves.toEqual({
      status: 'failed',
      error: 'EMBEDDING_FAILED',
    });
    expect(repository.markFailed).toHaveBeenCalledWith(expect.anything(), 'EMBEDDING_FAILED');
  });

  it('fails as TIMEOUT when the attempt runs out of time', async () => {
    const { service, embedder } = setup();
    const controller = new AbortController();
    jest.spyOn(embedder, 'embed').mockImplementation(() => {
      controller.abort(new DOMException('timed out', 'TimeoutError'));
      return Promise.reject(controller.signal.reason as Error);
    });

    await expect(
      service.ingest('doc-1', { signal: controller.signal, finalAttempt: true }),
    ).resolves.toEqual({ status: 'failed', error: 'TIMEOUT' });
  });

  it('fails as NO_TEXT_FOUND, without retrying, when there is no text', async () => {
    const { service } = setup({ ...DOC, content: '  \n ' });

    await expect(service.ingest('doc-1', attempt())).resolves.toEqual({
      status: 'failed',
      error: 'NO_TEXT_FOUND',
    });
  });

  it('fails as EMBEDDING_FAILED when the provider returns a vector of the wrong size', async () => {
    const { service, embedder } = setup();
    jest.spyOn(embedder, 'embed').mockResolvedValue([[1, 2, 3]]);

    await expect(service.ingest('doc-1', attempt())).resolves.toEqual({
      status: 'failed',
      error: 'EMBEDDING_FAILED',
    });
  });

  it('retries a database error and never logs its message', async () => {
    const { service, repository } = setup();
    repository.replaceChunks.mockRejectedValue(new Error('insert failed: Cleaning costs'));

    await expect(service.ingest('doc-1', attempt())).rejects.toMatchObject({
      code: 'INGESTION_FAILED',
    });
    expect(JSON.stringify(logs.map((spy) => spy.mock.calls as unknown))).not.toContain(
      'Cleaning costs',
    );
  });
});

describe('classifyIngestionError', () => {
  const signal = new AbortController().signal;

  it('keeps an IngestionFailure as it is', () => {
    const failure = new IngestionFailure('NO_TEXT_FOUND', false);
    expect(classifyIngestionError(failure, signal)).toBe(failure);
  });

  it('maps abort errors to TIMEOUT and unknown values to INGESTION_FAILED', () => {
    expect(classifyIngestionError(new DOMException('aborted', 'AbortError'), signal)).toMatchObject(
      { code: 'TIMEOUT', retryable: true },
    );
    expect(classifyIngestionError('weird', signal)).toMatchObject({
      code: 'INGESTION_FAILED',
      retryable: true,
    });
  });
});
