// Must stay first: sets the env that ConfigModule validates when AppModule is loaded.
import '../auth/auth-env';

import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { ApiErrorSchema, StatsOverviewSchema } from '@docubot/shared';

import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { CookieJar } from '../auth/cookies';
import { useTestDatabase } from '../db';
import { createDocument } from '../factories';

import type { App } from 'supertest/types';

const ORIGIN = 'http://localhost:3000';
const DAY = 24 * 60 * 60 * 1000;

describe('stats overview API (integration)', () => {
  const db = useTestDatabase();
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;

  async function signup(email: string) {
    const res = await request(server())
      .post('/auth/signup')
      .set('Origin', ORIGIN)
      .send({ name: 'Clinic Owner', email, password: 'correct-horse-battery' })
      .expect(201);
    const user = await db.prisma.user.findUniqueOrThrow({
      where: { email },
      include: { workspace: { include: { bot: true } } },
    });
    const workspace = user.workspace;
    const bot = workspace?.bot;
    if (!workspace || !bot) {
      throw new Error('signup did not create a workspace and bot');
    }
    return { jar: new CookieJar().store(res), bot: { id: bot.id, workspaceId: workspace.id } };
  }

  const overview = (jar: CookieJar, query = '') =>
    request(server()).get(`/stats/overview${query}`).set('Cookie', jar.header());

  interface Seed {
    daysAgo: number;
    question: string;
    status?: 'ANSWERED' | 'UNANSWERED';
    leadEmail?: string;
    /** Assistant answer: cites a document, is a fallback, or is missing. */
    answer?: 'sourced' | 'unsourced' | 'fallback';
  }

  let seq = 1000;
  async function seedConversation(
    bot: { id: string; workspaceId: string },
    spec: Seed,
  ): Promise<string> {
    const at = new Date(Date.now() - spec.daysAgo * DAY);
    const conversation = await db.prisma.conversation.create({
      data: {
        workspaceId: bot.workspaceId,
        botId: bot.id,
        number: ++seq,
        source: 'WIDGET',
        language: 'AR',
        status: spec.status ?? 'ANSWERED',
        leadEmail: spec.leadEmail ?? null,
        createdAt: at,
        lastMessageAt: at,
      },
    });
    await db.prisma.message.create({
      data: {
        conversationId: conversation.id,
        workspaceId: bot.workspaceId,
        role: 'USER',
        content: spec.question,
        language: 'AR',
        createdAt: at,
      },
    });
    if (spec.answer) {
      await db.prisma.message.create({
        data: {
          conversationId: conversation.id,
          workspaceId: bot.workspaceId,
          role: 'ASSISTANT',
          content: 'answer',
          fallback: spec.answer === 'fallback',
          sources:
            spec.answer === 'sourced'
              ? [{ documentId: 'd', documentName: 'faq.txt', chunkId: 'c', score: 0.9 }]
              : [],
          createdAt: new Date(at.getTime() + 1000),
        },
      });
    }
    return conversation.id;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('requires authentication and a valid range', async () => {
    await request(server()).get('/stats/overview').expect(401);

    const { jar } = await signup('range@clinic.example');
    const res = await overview(jar, '?range=1y').expect(400);
    expect(ApiErrorSchema.parse(res.body).error.code).toBeDefined();
  });

  it('returns zeros and no lists for a brand new workspace', async () => {
    const { jar } = await signup('empty@clinic.example');

    const body = StatsOverviewSchema.parse((await overview(jar).expect(200)).body);

    expect(body).toEqual({
      conversations: { value: 0, changePct: null },
      messagesAnswered: { value: 0, fromDocumentsPct: 0 },
      unanswered: { value: 0, withLead: 0 },
      documents: { value: 0, chunks: 0 },
      topQuestions: [],
      attention: [],
    });
  });

  it('computes exact numbers for the 7 and 30 day windows', async () => {
    const { jar, bot } = await signup('numbers@clinic.example');
    // Current 7 days: 4 conversations (2 unanswered, 1 with an email), 3 answers (2 sourced).
    await seedConversation(bot, { daysAgo: 1, question: 'الكشف بكام؟', answer: 'sourced' });
    await seedConversation(bot, { daysAgo: 2, question: 'الكشف بكام', answer: 'sourced' });
    const unansweredWithLead = await seedConversation(bot, {
      daysAgo: 3,
      question: 'بتعملوا زراعة شعر؟',
      status: 'UNANSWERED',
      leadEmail: 'visitor@example.com',
      answer: 'fallback',
    });
    const unansweredNoLead = await seedConversation(bot, {
      daysAgo: 1.5,
      question: 'Do you do braces?',
      status: 'UNANSWERED',
      answer: 'fallback',
    });
    await seedConversation(bot, { daysAgo: 4, question: 'hours?', answer: 'unsourced' });
    // Previous 7 days: 2 conversations. Older than 7 but inside 30 days: 3 more.
    await seedConversation(bot, { daysAgo: 9, question: 'old one', answer: 'sourced' });
    await seedConversation(bot, { daysAgo: 12, question: 'old two' });
    await seedConversation(bot, { daysAgo: 20, question: 'old three', answer: 'sourced' });
    await seedConversation(bot, { daysAgo: 40, question: 'ancient', answer: 'sourced' });
    await createDocument(db.prisma, bot.workspaceId, { status: 'READY' });
    await createDocument(db.prisma, bot.workspaceId, { status: 'READY' });
    await createDocument(db.prisma, bot.workspaceId, { status: 'FAILED' });
    await db.prisma.document.updateMany({
      where: { workspaceId: bot.workspaceId, status: 'READY' },
      data: { chunkCount: 8 },
    });

    const week = StatsOverviewSchema.parse((await overview(jar, '?range=7d').expect(200)).body);

    expect(week.conversations).toEqual({ value: 5, changePct: 150 });
    expect(week.messagesAnswered).toEqual({ value: 3, fromDocumentsPct: 67 });
    expect(week.unanswered).toEqual({ value: 2, withLead: 1 });
    expect(week.documents).toEqual({ value: 2, chunks: 16 });
    expect(week.topQuestions[0]).toEqual({ text: 'الكشف بكام؟', count: 2, language: 'AR' });
    expect(week.topQuestions).toHaveLength(4);
    expect(week.attention).toEqual([
      { conversationId: unansweredNoLead, question: 'Do you do braces?', hasLead: false },
      { conversationId: unansweredWithLead, question: 'بتعملوا زراعة شعر؟', hasLead: true },
    ]);

    const month = StatsOverviewSchema.parse((await overview(jar, '?range=30d').expect(200)).body);

    // 8 conversations in the last 30 days; the 30 days before hold only the 40-day-old one.
    expect(month.conversations).toEqual({ value: 8, changePct: 700 });
    expect(month.messagesAnswered.value).toBe(5);
  });

  it('defaults to 7 days and caches privately for a minute', async () => {
    const { jar } = await signup('headers@clinic.example');

    const res = await overview(jar).expect(200);

    expect(res.headers['cache-control']).toBe('private, max-age=60');
    expect(res.headers.vary).toContain('Cookie');
  });

  it('never mixes workspaces', async () => {
    const mine = await signup('mine@clinic.example');
    const other = await signup('other@clinic.example');
    await seedConversation(mine.bot, { daysAgo: 1, question: 'mine only', answer: 'sourced' });
    await seedConversation(other.bot, {
      daysAgo: 1,
      question: 'secret of the other clinic',
      status: 'UNANSWERED',
      leadEmail: 'lead@other.example',
      answer: 'fallback',
    });
    await createDocument(db.prisma, other.bot.workspaceId);

    const body = StatsOverviewSchema.parse((await overview(mine.jar).expect(200)).body);

    expect(body.conversations.value).toBe(1);
    expect(body.unanswered).toEqual({ value: 0, withLead: 0 });
    expect(body.documents.value).toBe(0);
    expect(body.attention).toEqual([]);
    expect(JSON.stringify(body)).not.toContain('secret of the other clinic');
  });

  it('answers in well under 150 ms (p95) on a seeded workspace', async () => {
    const { jar, bot } = await signup('perf@clinic.example');
    for (let i = 0; i < 60; i++) {
      await seedConversation(bot, {
        daysAgo: i / 4,
        question: `question ${i % 12}`,
        status: i % 5 === 0 ? 'UNANSWERED' : 'ANSWERED',
        answer: i % 5 === 0 ? 'fallback' : 'sourced',
      });
    }
    await overview(jar).expect(200); // warm-up: connection + query plans

    const timings: number[] = [];
    for (let i = 0; i < 40; i++) {
      const started = performance.now();
      await overview(jar).expect(200);
      timings.push(performance.now() - started);
    }
    timings.sort((a, b) => a - b);
    const p95 = timings[Math.ceil(timings.length * 0.95) - 1] ?? Infinity;
    // eslint-disable-next-line no-console -- the DoD asks for the p95 in the test log.
    console.info(`GET /stats/overview p95 = ${p95.toFixed(1)} ms over ${timings.length} calls`);

    expect(p95).toBeLessThan(150);
  });
});
