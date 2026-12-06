import { INGEST_DOCUMENT_JOB, IngestionPublisher } from './ingestion.publisher';

import type { JobQueue } from '../../queue/job-queue';

describe('IngestionPublisher', () => {
  it('enqueues ingest-document with only the document id', async () => {
    const queue: jest.Mocked<JobQueue> = { send: jest.fn().mockResolvedValue('job-1') };
    await new IngestionPublisher(queue).publish('doc-1');
    expect(INGEST_DOCUMENT_JOB).toBe('ingest-document');
    expect(queue.send).toHaveBeenCalledWith('ingest-document', { documentId: 'doc-1' });
  });

  it('propagates queue failures', async () => {
    const queue: jest.Mocked<JobQueue> = { send: jest.fn().mockRejectedValue(new Error('down')) };
    await expect(new IngestionPublisher(queue).publish('doc-1')).rejects.toThrow('down');
  });
});
