// Must stay first: sets the env that ConfigModule validates when AppModule is loaded.
import './ingestion-env';

import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { DocumentListSchema } from '@docubot/shared';

import { EMBEDDING_PROVIDER } from '../../src/ai/ai.providers';
import { EmbeddingError, type EmbeddingProvider } from '../../src/ai/embedding-provider';
import { FAKE_EMBEDDING_FAILURE_MARKER } from '../../src/ai/fake-ai.provider';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { INGEST_DOCUMENT_JOB } from '../../src/ingestion/ingestion.publisher';
import { IngestionTrigger } from '../../src/ingestion/ingestion.trigger';
import { IngestionWorker } from '../../src/ingestion/ingestion.worker';
import { JOB_QUEUE, type JobQueue } from '../../src/queue/job-queue';
import { CookieJar } from '../auth/cookies';
import { useTestDatabase } from '../db';
import { createDocument, createWorkspace } from '../factories';
import { documentFixture as fixture } from '../fixtures/documents';

import type { App } from 'supertest/types';

const CRON_SECRET = process.env.CRON_SECRET ?? '';
const ORIGIN = 'http://localhost:3000';

describe('Ingestion pipeline (integration, fake AI)', () => {
  const db = useTestDatabase();
  let app: INestApplication;
  let trigger: IngestionTrigger;
  let worker: IngestionWorker;
  let queue: JobQueue;
  let embedder: EmbeddingProvider;
  const server = (): App => app.getHttpServer() as App;

  async function signup(email: string): Promise<{ jar: CookieJar; workspaceId: string }> {
    const res = await request(server())
      .post('/auth/signup')
      .set('Origin', ORIGIN)
      .send({ name: 'Clinic Owner', email, password: 'correct-horse-battery' })
      .expect(201);
    const user = await db.prisma.user.findUniqueOrThrow({
      where: { email },
      include: { workspace: true },
    });
    return { jar: new CookieJar().store(res), workspaceId: user.workspace?.id ?? '' };
  }

  const newWorkspace = async (): Promise<string> => (await createWorkspace(db.prisma)).id;

  const chunkStats = (documentId: string) =>
    db.prisma.$queryRaw<{ rows: number; dims: number | null; workspaces: number }[]>`
      SELECT COUNT(*)::int AS rows, MIN(vector_dims("embedding"))::int AS dims,
             COUNT(DISTINCT "workspaceId")::int AS workspaces
      FROM "Chunk" WHERE "documentId" = ${documentId}`.then((rows) => rows[0]);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    trigger = app.get(IngestionTrigger);
    worker = app.get(IngestionWorker);
    queue = app.get<JobQueue>(JOB_QUEUE);
    embedder = app.get<EmbeddingProvider>(EMBEDDING_PROVIDER);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await trigger.idle();
  });

  afterAll(async () => {
    await app.close();
  });

  it('turns uploaded documents READY in the background with 768-dim chunks', async () => {
    const { jar, workspaceId } = await signup('owner@clinic.example');

    const res = await request(server())
      .post('/documents')
      .set('Origin', ORIGIN)
      .set('Cookie', jar.header())
      .attach('files', fixture('faq.txt'), { filename: 'faq.txt', contentType: 'text/plain' })
      .attach('files', fixture('clinic-locations.md'), {
        filename: 'clinic-locations.md',
        contentType: 'text/markdown',
      })
      .expect(201);
    expect(DocumentListSchema.parse(res.body).map((doc) => doc.status)).toEqual([
      'PROCESSING',
      'PROCESSING',
    ]);

    await trigger.idle();

    const list = await request(server()).get('/documents').set('Cookie', jar.header()).expect(200);
    const documents = DocumentListSchema.parse(list.body);
    expect(documents.map(({ status, error }) => ({ status, error }))).toEqual([
      { status: 'READY', error: null },
      { status: 'READY', error: null },
    ]);
    for (const document of documents) {
      expect(document.chunkCount).toBeGreaterThan(0);
      expect(await chunkStats(document.id)).toEqual({
        rows: document.chunkCount,
        dims: 768,
        workspaces: 1,
      });
    }
    const chunks = await db.prisma.chunk.findMany({ select: { workspaceId: true } });
    expect(chunks.every((chunk) => chunk.workspaceId === workspaceId)).toBe(true);
  });

  it('ends a forced provider failure in FAILED / EMBEDDING_FAILED, visible in the list', async () => {
    const { jar } = await signup('failing@clinic.example');

    await request(server())
      .post('/documents')
      .set('Origin', ORIGIN)
      .set('Cookie', jar.header())
      .attach('files', Buffer.from(`Prices ${FAKE_EMBEDDING_FAILURE_MARKER} for 2026.`), {
        filename: 'broken.txt',
        contentType: 'text/plain',
      })
      .expect(201);
    await trigger.idle();

    const list = await request(server()).get('/documents').set('Cookie', jar.header()).expect(200);
    expect(DocumentListSchema.parse(list.body)).toEqual([
      expect.objectContaining({ status: 'FAILED', error: 'EMBEDDING_FAILED', chunkCount: 0 }),
    ]);
  });

  it('never leaves a document PROCESSING once retries are exhausted', async () => {
    const workspaceId = await newWorkspace();
    const document = await createDocument(db.prisma, workspaceId, { status: 'PROCESSING' });
    const embed = jest
      .spyOn(embedder, 'embed')
      .mockRejectedValue(new EmbeddingError('Gemini returned HTTP 429', true));

    // Same policy shape as production, without waiting between attempts.
    await queue.send(
      INGEST_DOCUMENT_JOB,
      { documentId: document.id },
      { retryLimit: 2, retryDelay: 0, expireInSeconds: 60 },
    );
    await worker.drain();

    expect(embed).toHaveBeenCalledTimes(3);
    const stored = await db.prisma.document.findUniqueOrThrow({ where: { id: document.id } });
    expect(stored).toMatchObject({ status: 'FAILED', error: 'EMBEDDING_FAILED', chunkCount: 0 });
  });

  it('is idempotent: re-running a document replaces its chunks instead of adding more', async () => {
    const workspaceId = await newWorkspace();
    const document = await createDocument(db.prisma, workspaceId, {
      status: 'PROCESSING',
      content: Array.from({ length: 900 }, (_, i) => `word${i}`).join(' '),
    });

    await queue.send(INGEST_DOCUMENT_JOB, { documentId: document.id });
    await worker.drain();
    const first = await db.prisma.document.findUniqueOrThrow({ where: { id: document.id } });
    expect(first.status).toBe('READY');
    expect(first.chunkCount).toBeGreaterThan(1);

    // A duplicate job for a READY document is skipped.
    await queue.send(INGEST_DOCUMENT_JOB, { documentId: document.id });
    await expect(worker.drain()).resolves.toMatchObject({ skipped: 1 });

    // Re-index (DOC-12): back to PROCESSING and run again.
    await db.prisma.document.update({ where: { id: document.id }, data: { status: 'PROCESSING' } });
    await queue.send(INGEST_DOCUMENT_JOB, { documentId: document.id });
    await worker.drain();
    expect(await chunkStats(document.id)).toEqual({
      rows: first.chunkCount,
      dims: 768,
      workspaces: 1,
    });
  });

  it('fails a document whose job was lost with TIMEOUT', async () => {
    const workspaceId = await newWorkspace();
    const document = await createDocument(db.prisma, workspaceId, { status: 'PROCESSING' });
    await db.prisma.$executeRaw`
      UPDATE "Document" SET "updatedAt" = NOW() - INTERVAL '1 hour' WHERE "id" = ${document.id}`;

    await expect(worker.drain()).resolves.toMatchObject({ reaped: 1 });
    const stored = await db.prisma.document.findUniqueOrThrow({ where: { id: document.id } });
    expect(stored).toMatchObject({ status: 'FAILED', error: 'TIMEOUT' });
  });

  describe('GET /internal/ingestion/drain (Vercel Cron)', () => {
    it('401 without the cron secret', async () => {
      await request(server()).get('/internal/ingestion/drain').expect(401);
      await request(server())
        .get('/internal/ingestion/drain')
        .set('Authorization', 'Bearer wrong-secret')
        .expect(401);
    });

    it('drains pending jobs with the cron secret', async () => {
      const workspaceId = await newWorkspace();
      const document = await createDocument(db.prisma, workspaceId, { status: 'PROCESSING' });
      await queue.send(INGEST_DOCUMENT_JOB, { documentId: document.id });

      const res = await request(server())
        .get('/internal/ingestion/drain')
        .set('Authorization', `Bearer ${CRON_SECRET}`)
        .expect(200);

      expect(res.body).toMatchObject({ ready: 1 });
      const stored = await db.prisma.document.findUniqueOrThrow({ where: { id: document.id } });
      expect(stored.status).toBe('READY');
    });
  });
});
