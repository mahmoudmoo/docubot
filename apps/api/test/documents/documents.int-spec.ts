// Must stay first: sets the env that ConfigModule validates when AppModule is loaded.
import '../auth/auth-env';

import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { ApiErrorSchema, DocumentListSchema, MAX_DOCUMENT_BYTES } from '@docubot/shared';

import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { IngestionTrigger } from '../../src/ingestion/ingestion.trigger';
import { CookieJar } from '../auth/cookies';
import { useTestDatabase } from '../db';
import { createDocument } from '../factories';
import { documentFixture as fixture } from '../fixtures/documents';

import type { App } from 'supertest/types';

const ORIGIN = 'http://localhost:3000';
const PASSWORD = 'correct-horse-battery';

describe('Documents (integration)', () => {
  const db = useTestDatabase();
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;

  async function signup(email: string): Promise<{ jar: CookieJar; workspaceId: string }> {
    const res = await request(server())
      .post('/auth/signup')
      .set('Origin', ORIGIN)
      .send({ name: 'Clinic Owner', email, password: PASSWORD })
      .expect(201);
    const user = await db.prisma.user.findUniqueOrThrow({
      where: { email },
      include: { workspace: true },
    });
    return { jar: new CookieJar().store(res), workspaceId: user.workspace?.id ?? '' };
  }

  const upload = (jar: CookieJar) =>
    request(server()).post('/documents').set('Origin', ORIGIN).set('Cookie', jar.header());

  const errorCode = (body: unknown) => ApiErrorSchema.parse(body).error.code;

  beforeAll(async () => {
    // Ingestion itself is covered by test/ingestion; here documents must stay as uploaded.
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(IngestionTrigger)
      .useValue({ kick: jest.fn(), idle: () => Promise.resolve() })
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('authentication and CSRF', () => {
    it('GET /documents without a session -> 401', async () => {
      const res = await request(server()).get('/documents').expect(401);
      expect(errorCode(res.body)).toBe('UNAUTHORIZED');
    });

    it('POST /documents without a session -> 401', async () => {
      const res = await request(server())
        .post('/documents')
        .set('Origin', ORIGIN)
        .attach('files', fixture('faq.txt'), 'faq.txt')
        .expect(401);
      expect(errorCode(res.body)).toBe('UNAUTHORIZED');
    });

    it('POST /documents from a foreign origin -> 403', async () => {
      const { jar } = await signup('csrf@clinic.example');
      await request(server())
        .post('/documents')
        .set('Origin', 'https://evil.example')
        .set('Cookie', jar.header())
        .attach('files', fixture('faq.txt'), 'faq.txt')
        .expect(403);
      expect(await db.prisma.document.count()).toBe(0);
    });
  });

  describe('POST /documents', () => {
    it('stores text, answers PROCESSING without content and queues ingestion jobs', async () => {
      const { jar, workspaceId } = await signup('owner@clinic.example');

      const res = await upload(jar)
        .attach('files', fixture('faq.txt'), { filename: 'faq.txt', contentType: 'text/plain' })
        .attach('files', fixture('arabic.pdf'), {
          filename: 'الأسعار.pdf',
          contentType: 'application/pdf',
        })
        .expect(201);

      const docs = DocumentListSchema.parse(res.body);
      expect(docs.map(({ name, type, status }) => ({ name, type, status }))).toEqual([
        { name: 'faq.txt', type: 'TXT', status: 'PROCESSING' },
        { name: 'الأسعار.pdf', type: 'PDF', status: 'PROCESSING' },
      ]);
      for (const doc of res.body as Record<string, unknown>[]) {
        expect(doc).not.toHaveProperty('content');
        expect(doc).not.toHaveProperty('workspaceId');
      }

      const stored = await db.prisma.document.findMany({ orderBy: { name: 'asc' } });
      expect(stored.every((doc) => doc.workspaceId === workspaceId)).toBe(true);
      const pdf = stored.find((doc) => doc.type === 'PDF');
      expect(pdf?.content).toContain('العيادة مفتوحة من السبت إلى الخميس.');
      expect(pdf?.sizeBytes).toBe(fixture('arabic.pdf').length);

      const jobs = await db.prisma.$queryRaw<{ data: { documentId: string } }[]>`
        SELECT data FROM pgboss.job
        WHERE name = 'ingest-document' AND data->>'documentId' = ANY(${docs.map((d) => d.id)})`;
      // Exactly one job per document (the queue schema is shared with other suites).
      expect(jobs.map((job) => job.data.documentId).sort()).toEqual(docs.map((d) => d.id).sort());
    });

    it('suffixes duplicate names and stores a scanned PDF as FAILED / NO_TEXT_FOUND', async () => {
      const { jar } = await signup('dupes@clinic.example');
      await upload(jar).attach('files', fixture('faq.txt'), 'faq.txt').expect(201);

      const res = await upload(jar)
        .attach('files', fixture('faq.txt'), 'faq.txt')
        .attach('files', fixture('scanned.pdf'), 'scan.pdf')
        .expect(201);

      expect(DocumentListSchema.parse(res.body)).toEqual([
        expect.objectContaining({ name: 'faq (2).txt', status: 'PROCESSING' }),
        expect.objectContaining({ name: 'scan.pdf', status: 'FAILED', error: 'NO_TEXT_FOUND' }),
      ]);
    });

    it('415 UNSUPPORTED_FILE_TYPE for a spoofed extension, and stores nothing', async () => {
      const { jar } = await signup('spoof@clinic.example');
      const res = await upload(jar)
        .attach('files', fixture('faq.txt'), 'faq.txt')
        .attach('files', Buffer.from('<html><script>x</script></html>'), {
          filename: 'prices.pdf',
          contentType: 'application/pdf',
        })
        .expect(415);
      expect(errorCode(res.body)).toBe('UNSUPPORTED_FILE_TYPE');
      expect(await db.prisma.document.count()).toBe(0);
    });

    it('415 for an extension outside the allow-list', async () => {
      const { jar } = await signup('png@clinic.example');
      const res = await upload(jar)
        .attach('files', Buffer.from([0x89, 0x50, 0x4e, 0x47]), 'logo.png')
        .expect(415);
      expect(errorCode(res.body)).toBe('UNSUPPORTED_FILE_TYPE');
    });

    it('413 FILE_TOO_LARGE above the per-file limit', async () => {
      const { jar } = await signup('big@clinic.example');
      const res = await upload(jar)
        .attach('files', Buffer.alloc(MAX_DOCUMENT_BYTES + 1, 0x61), 'big.txt')
        .expect(413);
      expect(errorCode(res.body)).toBe('FILE_TOO_LARGE');
    });

    it('400 TOO_MANY_FILES above 5 files per request', async () => {
      const { jar } = await signup('many@clinic.example');
      let req = upload(jar);
      for (let i = 0; i < 6; i++) {
        req = req.attach('files', fixture('faq.txt'), `faq-${i}.txt`);
      }
      const res = await req.expect(400);
      expect(errorCode(res.body)).toBe('TOO_MANY_FILES');
    });

    it('400 VALIDATION_ERROR without files', async () => {
      const { jar } = await signup('empty@clinic.example');
      const res = await upload(jar).send({}).expect(400);
      expect(errorCode(res.body)).toBe('VALIDATION_ERROR');
    });

    it('409 DOCUMENT_LIMIT_REACHED when the workspace holds 20 documents', async () => {
      const { jar, workspaceId } = await signup('full@clinic.example');
      for (let i = 0; i < 20; i++) {
        await createDocument(db.prisma, workspaceId);
      }
      const res = await upload(jar).attach('files', fixture('faq.txt'), 'faq.txt').expect(409);
      expect(errorCode(res.body)).toBe('DOCUMENT_LIMIT_REACHED');
      expect(await db.prisma.document.count({ where: { workspaceId } })).toBe(20);
    });

    it('never lets concurrent uploads exceed the quota', async () => {
      const { jar, workspaceId } = await signup('race@clinic.example');
      for (let i = 0; i < 19; i++) {
        await createDocument(db.prisma, workspaceId);
      }
      const results = await Promise.all(
        [0, 1, 2].map((i) => upload(jar).attach('files', fixture('faq.txt'), `race-${i}.txt`)),
      );
      expect(results.map((res) => res.status).sort()).toEqual([201, 409, 409]);
      expect(await db.prisma.document.count({ where: { workspaceId } })).toBe(20);
    });
  });

  describe('GET /documents', () => {
    it('lists only the own workspace, newest first, with an optional status filter', async () => {
      const owner = await signup('a@clinic.example');
      const other = await signup('b@clinic.example');
      await createDocument(db.prisma, other.workspaceId, { name: 'other.txt' });
      const old = await createDocument(db.prisma, owner.workspaceId, {
        name: 'old.txt',
        status: 'READY',
      });
      await db.prisma.document.update({
        where: { id: old.id },
        data: { createdAt: new Date('2026-01-01T00:00:00Z') },
      });
      await createDocument(db.prisma, owner.workspaceId, { name: 'new.txt', status: 'FAILED' });

      const res = await request(server())
        .get('/documents')
        .set('Cookie', owner.jar.header())
        .expect(200);
      const docs = DocumentListSchema.parse(res.body);
      expect(docs.map((doc) => doc.name)).toEqual(['new.txt', 'old.txt']);
      expect((res.body as Record<string, unknown>[])[0]).not.toHaveProperty('content');

      const failed = await request(server())
        .get('/documents?status=FAILED')
        .set('Cookie', owner.jar.header())
        .expect(200);
      expect(DocumentListSchema.parse(failed.body).map((doc) => doc.name)).toEqual(['new.txt']);
    });

    it('400 VALIDATION_ERROR for an unknown status', async () => {
      const { jar } = await signup('query@clinic.example');
      const res = await request(server())
        .get('/documents?status=DONE')
        .set('Cookie', jar.header())
        .expect(400);
      expect(errorCode(res.body)).toBe('VALIDATION_ERROR');
    });
  });
});
