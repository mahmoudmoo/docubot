// Must stay first: sets the env that ConfigModule validates when AppModule is loaded.
import '../ingestion/ingestion-env';

import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import {
  ApiErrorSchema,
  DocumentListSchema,
  DocumentSchema,
  MAX_DOCUMENTS_PER_WORKSPACE,
} from '@docubot/shared';

import { EMBEDDING_PROVIDER } from '../../src/ai/ai.providers';
import { type EmbeddingProvider } from '../../src/ai/embedding-provider';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { VectorRepository } from '../../src/database/vector.repository';
import { IngestionTrigger } from '../../src/ingestion/ingestion.trigger';
import { CookieJar } from '../auth/cookies';
import { useTestDatabase } from '../db';
import { createConversation, createDocument, createMessage } from '../factories';

import type { App } from 'supertest/types';

const ORIGIN = 'http://localhost:3000';
const QUESTION = 'Do you do teeth whitening?';
const ANSWER = 'Yes, professional whitening costs 800 EGP.';

describe('Text/FAQ entries, delete and re-index (integration, fake AI)', () => {
  const db = useTestDatabase();
  let app: INestApplication;
  let trigger: IngestionTrigger;
  let embedder: EmbeddingProvider;
  let vectors: VectorRepository;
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

  const call = (method: 'post' | 'delete' | 'get', path: string, jar: CookieJar) => {
    const http = request(server());
    const req =
      method === 'post'
        ? http.post(path)
        : method === 'delete'
          ? http.delete(path)
          : http.get(path);
    return req.set('Origin', ORIGIN).set('Cookie', jar.header());
  };

  const addFaq = async (jar: CookieJar, question = QUESTION, answer = ANSWER) =>
    DocumentSchema.parse(
      (await call('post', '/documents/text', jar).send({ question, answer }).expect(201)).body,
    );

  /** Chunks the bot could retrieve for `text` in the workspace. */
  async function retrieve(workspaceId: string, text: string) {
    const [embedding] = await embedder.embed([text], { task: 'query' });
    return vectors.searchSimilar(workspaceId, embedding ?? [], 5);
  }

  const errorCode = (body: unknown) => ApiErrorSchema.parse(body).error.code;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    trigger = app.get(IngestionTrigger);
    embedder = app.get<EmbeddingProvider>(EMBEDDING_PROVIDER);
    vectors = app.get(VectorRepository);
  });

  afterEach(async () => {
    await trigger.idle();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('POST /documents/text', () => {
    it('stores an FAQ as Q/A text, turns READY and is retrievable by its question', async () => {
      const { jar, workspaceId } = await signup('faq@clinic.example');

      const created = await addFaq(jar);
      expect(created).toMatchObject({
        name: `FAQ: ${QUESTION}`,
        type: 'TEXT',
        status: 'PROCESSING',
      });
      await trigger.idle();

      const stored = await db.prisma.document.findUniqueOrThrow({ where: { id: created.id } });
      expect(stored).toMatchObject({
        status: 'READY',
        content: `Q: ${QUESTION}\nA: ${ANSWER}`,
        error: null,
      });
      expect(stored.chunkCount).toBeGreaterThan(0);

      const hits = await retrieve(workspaceId, `Q: ${QUESTION}\nA: ${ANSWER}`);
      expect(hits[0]).toMatchObject({ documentId: created.id });
      expect(hits[0]?.content).toContain(QUESTION);
    });

    it('stores a titled free text', async () => {
      const { jar } = await signup('text@clinic.example');
      const res = await call('post', '/documents/text', jar)
        .send({ title: 'Parking', text: 'Free parking behind the building.' })
        .expect(201);
      expect(DocumentSchema.parse(res.body)).toMatchObject({ name: 'Parking', type: 'TEXT' });
      expect(res.body).not.toHaveProperty('content');
    });

    it.each([
      ['a question shorter than 3 characters', { question: 'Hi', answer: 'Hello there' }],
      ['an answer above 5000 characters', { question: 'Long?', answer: 'a'.repeat(5001) }],
      ['a question above 300 characters', { question: 'q'.repeat(301), answer: 'abc' }],
      ['a body mixing both shapes', { question: 'Open?', answer: 'Yes', title: 'x' }],
      ['an empty body', {}],
    ])('rejects %s with 400', async (_name, body) => {
      const { jar } = await signup(`bad-${Math.random().toString(36).slice(2)}@clinic.example`);
      const res = await call('post', '/documents/text', jar).send(body).expect(400);
      expect(errorCode(res.body)).toBe('VALIDATION_ERROR');
    });

    it('requires a session (401) and a same-site origin (403)', async () => {
      const { jar } = await signup('csrf@clinic.example');
      await request(server())
        .post('/documents/text')
        .set('Origin', ORIGIN)
        .send({ question: QUESTION, answer: ANSWER })
        .expect(401);
      await request(server())
        .post('/documents/text')
        .set('Origin', 'https://evil.example')
        .set('Cookie', jar.header())
        .send({ question: QUESTION, answer: ANSWER })
        .expect(403);
    });

    it('enforces the per-workspace document limit with 409', async () => {
      const { jar, workspaceId } = await signup('full@clinic.example');
      await Promise.all(
        Array.from({ length: MAX_DOCUMENTS_PER_WORKSPACE }, () =>
          createDocument(db.prisma, workspaceId),
        ),
      );
      const res = await call('post', '/documents/text', jar)
        .send({ question: QUESTION, answer: ANSWER })
        .expect(409);
      expect(errorCode(res.body)).toBe('DOCUMENT_LIMIT_REACHED');
    });
  });

  describe('short FAQ entries (DOC-29)', () => {
    /** Waits for ingestion and checks the FAQ is READY as one retrievable chunk with its Q and A. */
    async function expectOneRetrievableChunk(workspaceId: string, id: string, content: string) {
      await trigger.idle();
      const stored = await db.prisma.document.findUniqueOrThrow({ where: { id } });
      expect(stored).toMatchObject({ status: 'READY', error: null, chunkCount: 1, content });
      const hits = await retrieve(workspaceId, content);
      expect(hits[0]).toMatchObject({ documentId: id, content });
    }

    it.each([
      ['a short Arabic FAQ (production report)', 'الكشف بكام', 'الكشف بـ 300 جنيه'],
      ['a short Arabic FAQ with a numeric answer', 'الكشف بكام ؟', '300'],
      ['an Arabic question with an English answer', 'الكشف بكام', '300 EGP'],
      ['a short English FAQ', 'Price?', '300 EGP'],
    ])('turns %s READY with one chunk holding the question and answer', async (_, q, a) => {
      const { jar, workspaceId } = await signup(
        `short-${Math.random().toString(36).slice(2)}@clinic.example`,
      );
      const created = await addFaq(jar, q, a);
      await expectOneRetrievableChunk(workspaceId, created.id, `Q: ${q}\nA: ${a}`);
    });

    it('indexes an answer added from a conversation (the dialog sends its first question)', async () => {
      const { jar, workspaceId } = await signup('dialog@clinic.example');
      const bot = await db.prisma.bot.findUniqueOrThrow({ where: { workspaceId } });
      const conversation = await createConversation(db.prisma, bot, { status: 'UNANSWERED' });
      await createMessage(db.prisma, conversation, {
        role: 'USER',
        content: 'السلام عليكم\nالكشف بكام ؟',
      });
      const detail = await call('get', `/conversations/${conversation.id}`, jar).expect(200);
      const question = (detail.body as { firstQuestion: string }).firstQuestion;

      const created = await addFaq(jar, question, '300');
      await expectOneRetrievableChunk(workspaceId, created.id, `Q: ${question}\nA: 300`);
    });

    it('recovers an FAQ that failed before the fix through Re-index', async () => {
      const { jar, workspaceId } = await signup('recover@clinic.example');
      const content = 'Q: الكشف بكام ؟\nA: 300';
      const failed = await createDocument(db.prisma, workspaceId, {
        name: 'FAQ: الكشف بكام ؟',
        type: 'TEXT',
        status: 'FAILED',
        content,
      });
      await db.prisma.document.update({
        where: { id: failed.id },
        data: { error: 'NO_TEXT_FOUND' },
      });

      await call('post', `/documents/${failed.id}/reindex`, jar).expect(202);
      await expectOneRetrievableChunk(workspaceId, failed.id, content);
    });
  });

  describe('DELETE /documents/:id', () => {
    it('removes the document and its chunks: the bot can no longer retrieve it', async () => {
      const { jar, workspaceId } = await signup('delete@clinic.example');
      const created = await addFaq(jar);
      await trigger.idle();
      expect((await retrieve(workspaceId, QUESTION)).map((hit) => hit.documentId)).toContain(
        created.id,
      );

      await call('delete', `/documents/${created.id}`, jar).expect(204);

      expect(await db.prisma.document.count({ where: { id: created.id } })).toBe(0);
      expect(await db.prisma.chunk.count({ where: { documentId: created.id } })).toBe(0);
      expect(await retrieve(workspaceId, QUESTION)).toEqual([]);
      const list = await call('get', '/documents', jar).expect(200);
      expect(list.body).toEqual([]);
    });

    it("answers 404 for another workspace's document and leaves it untouched", async () => {
      const owner = await signup('victim@clinic.example');
      const attacker = await signup('attacker@clinic.example');
      const created = await addFaq(owner.jar);
      await trigger.idle();

      const res = await call('delete', `/documents/${created.id}`, attacker.jar).expect(404);
      expect(errorCode(res.body)).toBe('NOT_FOUND');
      await call('delete', '/documents/does-not-exist', attacker.jar).expect(404);

      expect(await db.prisma.document.count({ where: { id: created.id } })).toBe(1);
      expect(await db.prisma.chunk.count({ where: { documentId: created.id } })).toBeGreaterThan(0);
    });

    it('requires a session', async () => {
      await request(server()).delete('/documents/x').set('Origin', ORIGIN).expect(401);
    });
  });

  describe('POST /documents/:id/reindex', () => {
    it('answers 202 PROCESSING, then READY again with the chunks replaced (not duplicated)', async () => {
      const { jar, workspaceId } = await signup('reindex@clinic.example');
      const created = await addFaq(jar);
      await trigger.idle();
      const before = await db.prisma.document.findUniqueOrThrow({ where: { id: created.id } });
      expect(before.status).toBe('READY');

      const res = await call('post', `/documents/${created.id}/reindex`, jar).expect(202);
      expect(DocumentSchema.parse(res.body)).toMatchObject({
        id: created.id,
        status: 'PROCESSING',
      });
      await trigger.idle();

      const after = await db.prisma.document.findUniqueOrThrow({ where: { id: created.id } });
      expect(after).toMatchObject({ status: 'READY', error: null, chunkCount: before.chunkCount });
      expect(await db.prisma.chunk.count({ where: { documentId: created.id } })).toBe(
        before.chunkCount,
      );
      expect((await retrieve(workspaceId, QUESTION)).length).toBeGreaterThan(0);
    });

    it('re-runs a FAILED document', async () => {
      const { jar, workspaceId } = await signup('retry@clinic.example');
      const failed = await createDocument(db.prisma, workspaceId, { status: 'FAILED' });
      await db.prisma.document.update({ where: { id: failed.id }, data: { error: 'TIMEOUT' } });

      await call('post', `/documents/${failed.id}/reindex`, jar).expect(202);
      await trigger.idle();

      expect(
        await db.prisma.document.findUniqueOrThrow({ where: { id: failed.id } }),
      ).toMatchObject({ status: 'READY', error: null });
    });

    it('answers 409 while the document is already PROCESSING', async () => {
      const { jar, workspaceId } = await signup('busy@clinic.example');
      const busy = await createDocument(db.prisma, workspaceId, { status: 'PROCESSING' });
      const res = await call('post', `/documents/${busy.id}/reindex`, jar).expect(409);
      expect(errorCode(res.body)).toBe('CONFLICT');
    });

    it("answers 404 for another workspace's document and does not touch it", async () => {
      const owner = await signup('owner2@clinic.example');
      const attacker = await signup('attacker2@clinic.example');
      const doc = await createDocument(db.prisma, owner.workspaceId, { status: 'READY' });

      await call('post', `/documents/${doc.id}/reindex`, attacker.jar).expect(404);
      await call('post', '/documents/does-not-exist/reindex', attacker.jar).expect(404);

      expect((await db.prisma.document.findUniqueOrThrow({ where: { id: doc.id } })).status).toBe(
        'READY',
      );
    });
  });

  describe('POST /documents/reindex (all ready documents)', () => {
    it('re-indexes only the READY documents of the own workspace, with fresh chunks', async () => {
      const owner = await signup('bulk@clinic.example');
      const other = await signup('bulk-other@clinic.example');
      const ready = await addFaq(owner.jar);
      const otherReady = await addFaq(other.jar);
      await trigger.idle();
      const failed = await createDocument(db.prisma, owner.workspaceId, { status: 'FAILED' });
      const oldChunks = await db.prisma.chunk.findMany({
        where: { documentId: ready.id },
        select: { id: true },
      });
      const otherChunks = await db.prisma.chunk.findMany({
        where: { documentId: otherReady.id },
        select: { id: true },
      });

      const res = await call('post', '/documents/reindex', owner.jar).expect(202);
      expect(DocumentListSchema.parse(res.body)).toEqual([
        expect.objectContaining({ id: ready.id, status: 'PROCESSING' }),
      ]);
      await trigger.idle();

      expect(await db.prisma.document.findUniqueOrThrow({ where: { id: ready.id } })).toMatchObject(
        { status: 'READY', error: null },
      );
      const newChunks = await db.prisma.chunk.findMany({
        where: { documentId: ready.id },
        select: { id: true },
      });
      expect(newChunks.length).toBeGreaterThan(0);
      expect(newChunks.some(({ id }) => oldChunks.some((old) => old.id === id))).toBe(false);
      expect((await retrieve(owner.workspaceId, QUESTION)).length).toBeGreaterThan(0);
      // Tenant isolation: the other workspace's chunks were not touched.
      expect(
        await db.prisma.chunk.findMany({
          where: { documentId: otherReady.id },
          select: { id: true },
        }),
      ).toEqual(otherChunks);
      expect(
        (await db.prisma.document.findUniqueOrThrow({ where: { id: failed.id } })).status,
      ).toBe('FAILED');
    });

    it('answers 202 with an empty list when nothing is READY', async () => {
      const { jar } = await signup('bulk-empty@clinic.example');
      const res = await call('post', '/documents/reindex', jar).expect(202);
      expect(res.body).toEqual([]);
    });

    it('requires a session (401) and a same-site origin (403)', async () => {
      await request(server()).post('/documents/reindex').set('Origin', ORIGIN).expect(401);
      const { jar } = await signup('bulk-csrf@clinic.example');
      await request(server())
        .post('/documents/reindex')
        .set('Origin', 'https://evil.example')
        .set('Cookie', jar.header())
        .expect(403);
    });
  });
});
