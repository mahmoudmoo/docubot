import { INGEST_DOCUMENT_JOB, INGEST_JOB_OPTIONS, IngestionPublisher } from './ingestion.publisher';

import type { JobQueue } from '../queue/job-queue';

function queueWith(send: jest.Mock): JobQueue {
  return {
    send,
    fetch: jest.fn(),
    complete: jest.fn(),
    fail: jest.fn(),
    maintain: jest.fn(),
  };
}

describe('IngestionPublisher', () => {
  it('enqueues ingest-document with only the document id and the retry policy', async () => {
    const send = jest.fn().mockResolvedValue('job-1');
    await new IngestionPublisher(queueWith(send)).publish('doc-1');

    expect(INGEST_DOCUMENT_JOB).toBe('ingest-document');
    expect(send).toHaveBeenCalledWith(
      'ingest-document',
      { documentId: 'doc-1' },
      INGEST_JOB_OPTIONS,
    );
    expect(INGEST_JOB_OPTIONS).toMatchObject({ retryLimit: 3, retryBackoff: true });
  });

  it('propagates queue failures', async () => {
    const send = jest.fn().mockRejectedValue(new Error('down'));
    await expect(new IngestionPublisher(queueWith(send)).publish('doc-1')).rejects.toThrow('down');
  });
});
