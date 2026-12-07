// Must stay first: sets the env that ConfigModule validates when AppModule is loaded.
import '../auth/auth-env';

import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { ApiErrorSchema, type ChatEvent, WidgetConfigSchema } from '@docubot/shared';

import { EMBEDDING_PROVIDER } from '../../src/ai/ai.providers';
import { type EmbeddingProvider } from '../../src/ai/embedding-provider';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { type Bot } from '../../src/generated/prisma/client';
import { useTestDatabase } from '../db';
import { createBot, createChunk, createDocument, createWorkspace } from '../factories';

import type { App } from 'supertest/types';

const SITE = 'https://smilecare.example';
const VISITOR_A = '0b6f0a7e-3f1c-4c8e-9a51-2c1d8f0e4b7a';
const VISITOR_B = '6f1d3a52-8c0e-4b9a-a7d4-0e2f5c9b1a63';
const CHECKUP_AR = 'الكشف بكام؟';
const OUT_OF_SCOPE_AR = 'بتعملوا زراعة شعر؟';

function parseSse(text: string): ChatEvent[] {
  return text
    .split('\n\n')
    .filter((block) => block.startsWith('event: '))
    .map((block) => {
      const [eventLine = '', dataLine = ''] = block.split('\n');
      return {
        event: eventLine.slice('event: '.length),
        data: JSON.parse(dataLine.slice('data: '.length)) as unknown,
      } as ChatEvent;
    });
}

const eventOf = <E extends ChatEvent['event']>(events: ChatEvent[], name: E) =>
  events.find((event) => event.event === name) as Extract<ChatEvent, { event: E }> | undefined;

describe('Public widget API (integration, fake AI)', () => {
  const db = useTestDatabase();
  let app: INestApplication;
  let embedder: EmbeddingProvider;
  let bot: Bot;
  const server = (): App => app.getHttpServer() as App;
  const path = (suffix: string, key = bot.publicKey) => `/public/bots/${key}/${suffix}`;

  const chat = (body: Record<string, unknown>, origin = SITE) =>
    request(server()).post(path('chat')).set('Origin', origin).send(body);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    embedder = app.get<EmbeddingProvider>(EMBEDDING_PROVIDER);
  });

  beforeEach(async () => {
    const workspace = await createWorkspace(db.prisma, { name: 'Smile Care' });
    bot = await createBot(db.prisma, workspace.id, {
      name: 'Smile Assistant',
      allowedDomains: ['smilecare.example', '*.smilecare.example'],
    });
    const document = await createDocument(db.prisma, workspace.id, {
      name: 'prices-2026.pdf',
      content: 'الكشف 300 جنيه.',
    });
    const [embedding] = await embedder.embed([CHECKUP_AR], { task: 'query' });
    await createChunk(db.prisma, document, {
      content: 'الكشف 300 جنيه.',
      embedding: embedding ?? [],
    });
  });

  afterAll(async () => {
    await app.close();
  });

  describe('GET config', () => {
    it('returns only the public settings, with CORS for the allowed origin and no credentials', async () => {
      const res = await request(server())
        .get(path('config'))
        .set('Origin', 'https://www.smilecare.example')
        .expect(200);

      expect(WidgetConfigSchema.parse(res.body)).toEqual({
        name: 'Smile Assistant',
        businessName: 'Smile Care',
        welcomeMessage: 'Hi! How can I help?',
        color: '#4F46E5',
        suggestedQuestions: ['What are your opening hours?'],
        language: 'auto',
      });
      expect(res.headers['access-control-allow-origin']).toBe('https://www.smilecare.example');
      expect(res.headers['access-control-allow-credentials']).toBeUndefined();
      expect(res.headers.vary).toMatch(/Origin/);
    });

    it.each([
      ['a disallowed origin', 'https://evil.example'],
      ['a look-alike origin', 'https://smilecare.example.evil.net'],
    ])('403s %s without CORS headers', async (_label, origin) => {
      const res = await request(server()).get(path('config')).set('Origin', origin).expect(403);
      expect(ApiErrorSchema.parse(res.body).error.code).toBe('ORIGIN_NOT_ALLOWED');
      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    });

    it('403s a request without Origin', async () => {
      const res = await request(server()).get(path('config')).expect(403);
      expect(ApiErrorSchema.parse(res.body).error.code).toBe('ORIGIN_NOT_ALLOWED');
    });

    it('serves a same-origin GET (browsers omit Origin) by its Referer, e.g. the demo page', async () => {
      await request(server())
        .get(path('config'))
        .set('Referer', `${SITE}/en/demo`)
        .set('Sec-Fetch-Site', 'same-origin')
        .expect(200);
      await request(server())
        .get(path('config'))
        .set('Referer', `${SITE}/en/demo`)
        .set('Sec-Fetch-Site', 'cross-site')
        .expect(403);
    });

    it('404s an unknown key and a rotated-away key', async () => {
      await request(server())
        .get(path('config', 'bot_AAAAAAAAAAAAAAAA'))
        .set('Origin', SITE)
        .expect(404);
      const oldKey = bot.publicKey;
      await db.prisma.bot.update({
        where: { id: bot.id },
        data: { publicKey: 'bot_BBBBBBBBBBBBBBBB' },
      });
      await request(server()).get(path('config', oldKey)).set('Origin', SITE).expect(404);
    });
  });

  describe('CORS preflight', () => {
    it('answers an allowed origin with that origin only, never * or credentials', async () => {
      const res = await request(server())
        .options(path('chat'))
        .set('Origin', SITE)
        .set('Access-Control-Request-Method', 'POST')
        .set('Access-Control-Request-Headers', 'content-type')
        .expect(204);

      expect(res.headers['access-control-allow-origin']).toBe(SITE);
      expect(res.headers['access-control-allow-methods']).toContain('POST');
      expect(res.headers['access-control-allow-headers']).toBe('Content-Type');
      expect(res.headers['access-control-allow-credentials']).toBeUndefined();
    });

    it('preflights the feedback route too', async () => {
      await request(server())
        .options(path('messages/m1/feedback'))
        .set('Origin', SITE)
        .set('Access-Control-Request-Method', 'PATCH')
        .expect(204);
    });

    it('refuses a disallowed origin', async () => {
      const res = await request(server())
        .options(path('chat'))
        .set('Origin', 'https://evil.example')
        .set('Access-Control-Request-Method', 'POST')
        .expect(403);
      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    });

    it('keeps the dashboard CORS policy for dashboard routes', async () => {
      const res = await request(server())
        .options('/chat/playground')
        .set('Origin', 'http://localhost:3000')
        .set('Access-Control-Request-Method', 'POST')
        .expect(204);
      expect(res.headers['access-control-allow-credentials']).toBe('true');
    });
  });

  describe('POST chat', () => {
    it('streams an Arabic answer with its source to an allowed origin (no debug event)', async () => {
      const res = await chat({ visitorId: VISITOR_A, message: CHECKUP_AR }).expect(200);

      expect(res.headers['content-type']).toBe('text/event-stream; charset=utf-8');
      expect(res.headers['access-control-allow-origin']).toBe(SITE);
      const events = parseSse(res.text);
      expect(events.map((event) => event.event)).not.toContain('debug');
      expect(eventOf(events, 'meta')?.data.language).toBe('ar');
      expect(eventOf(events, 'sources')?.data.map((source) => source.documentName)).toEqual([
        'prices-2026.pdf',
      ]);
      expect(eventOf(events, 'done')?.data.fallback).toBe(false);

      const conversation = await db.prisma.conversation.findFirstOrThrow({
        where: { botId: bot.id },
      });
      expect(conversation).toMatchObject({ source: 'WIDGET', visitorId: VISITOR_A });
    });

    it('403s a disallowed origin before any AI work', async () => {
      await chat({ visitorId: VISITOR_A, message: CHECKUP_AR }, 'https://evil.example').expect(403);
      await expect(db.prisma.conversation.count()).resolves.toBe(0);
    });

    it("lets a visitor continue their own conversation but 404s anyone else's", async () => {
      const first = await chat({ visitorId: VISITOR_A, message: CHECKUP_AR }).expect(200);
      const conversationId = eventOf(parseSse(first.text), 'meta')?.data.conversationId ?? '';

      await chat({ visitorId: VISITOR_A, conversationId, message: 'Thanks' }).expect(200);
      const res = await chat({ visitorId: VISITOR_B, conversationId, message: 'Hi' }).expect(404);
      expect(ApiErrorSchema.parse(res.body).error.code).toBe('NOT_FOUND');
      await expect(db.prisma.message.count({ where: { conversationId } })).resolves.toBe(4);
    });

    it('400s an invalid visitor id or an over-long message', async () => {
      await chat({ visitorId: 'visitor-1', message: 'Hi' }).expect(400);
      await chat({ visitorId: VISITOR_A, message: 'a'.repeat(1001) }).expect(400);
    });

    it('413s a body above 8 KB', async () => {
      const res = await chat({ visitorId: VISITOR_A, message: 'a'.repeat(9000) }).expect(413);
      expect(ApiErrorSchema.parse(res.body).error.code).toBe('PAYLOAD_TOO_LARGE');
    });

    it('429s the 21st message of a visitor within a minute, with Retry-After', async () => {
      // Empty messages are counted (the limit runs before validation) and never reach the AI.
      for (let i = 0; i < 20; i++) {
        await chat({ visitorId: VISITOR_A, message: ' ' }).expect(400);
      }
      const res = await chat({ visitorId: VISITOR_A, message: CHECKUP_AR }).expect(429);

      expect(ApiErrorSchema.parse(res.body).error.code).toBe('RATE_LIMITED');
      expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
      expect(res.headers['access-control-allow-origin']).toBe(SITE);
      expect(res.headers['access-control-expose-headers']).toBe('Retry-After');
      // Another visitor is not affected.
      await chat({ visitorId: VISITOR_B, message: CHECKUP_AR }).expect(200);
    });

    it("applies a bot's stricter overrides (the live demo: 10/min per visitor)", async () => {
      await db.prisma.bot.update({
        where: { id: bot.id },
        data: { widgetVisitorPerMinute: 10, widgetDailyLimit: 500 },
      });
      for (let i = 0; i < 10; i++) {
        await chat({ visitorId: VISITOR_A, message: ' ' }).expect(400);
      }

      const res = await chat({ visitorId: VISITOR_A, message: CHECKUP_AR }).expect(429);

      expect(ApiErrorSchema.parse(res.body).error.code).toBe('RATE_LIMITED');
    });
  });

  describe('PATCH feedback', () => {
    async function answerOf(visitorId: string): Promise<string> {
      const res = await chat({ visitorId, message: CHECKUP_AR }).expect(200);
      return eventOf(parseSse(res.text), 'done')?.data.messageId ?? '';
    }

    const rate = (messageId: string, body: Record<string, unknown>, origin = SITE) =>
      request(server())
        .patch(path(`messages/${messageId}/feedback`))
        .set('Origin', origin)
        .send(body);

    it("rates the visitor's own answer and returns only the rating", async () => {
      const messageId = await answerOf(VISITOR_A);

      const res = await rate(messageId, { visitorId: VISITOR_A, feedback: 'DOWN' }).expect(200);

      expect(res.body).toEqual({ messageId, feedback: 'DOWN' });
      const conversation = await db.prisma.conversation.findFirstOrThrow({
        where: { botId: bot.id },
      });
      expect(conversation.hasNegativeFeedback).toBe(true);
    });

    it("404s another visitor's message and 403s a disallowed origin", async () => {
      const messageId = await answerOf(VISITOR_A);
      await rate(messageId, { visitorId: VISITOR_B, feedback: 'UP' }).expect(404);
      await rate(
        messageId,
        { visitorId: VISITOR_A, feedback: 'UP' },
        'https://evil.example',
      ).expect(403);
    });

    it('400s an invalid rating', async () => {
      const messageId = await answerOf(VISITOR_A);
      await rate(messageId, { visitorId: VISITOR_A, feedback: 'LOVE' }).expect(400);
    });

    it("404s a message of another tenant's bot", async () => {
      const other = await createWorkspace(db.prisma);
      const otherBot = await createBot(db.prisma, other.id, {
        allowedDomains: ['smilecare.example'],
      });
      const messageId = await answerOf(VISITOR_A);
      await request(server())
        .patch(path(`messages/${messageId}/feedback`, otherBot.publicKey))
        .set('Origin', SITE)
        .send({ visitorId: VISITOR_A, feedback: 'UP' })
        .expect(404);
    });
  });

  describe('POST conversations/:id/lead', () => {
    async function unanswered(visitorId = VISITOR_A) {
      const res = await chat({ visitorId, message: OUT_OF_SCOPE_AR }).expect(200);
      const events = parseSse(res.text);
      return {
        conversationId: eventOf(events, 'meta')?.data.conversationId ?? '',
        done: eventOf(events, 'done')?.data,
      };
    }

    const lead = (conversationId: string, body: Record<string, unknown>, origin = SITE) =>
      request(server())
        .post(path(`conversations/${conversationId}/lead`))
        .set('Origin', origin)
        .send(body);

    it('offers the form on a fallback and saves the email the owner then sees', async () => {
      const { conversationId, done } = await unanswered();
      expect(done).toMatchObject({ fallback: true, askEmail: true });

      const res = await lead(conversationId, {
        visitorId: VISITOR_A,
        email: ' Visitor@Example.com ',
      }).expect(200);

      expect(res.body).toEqual({ conversationId, saved: true });
      expect(res.headers['access-control-allow-origin']).toBe(SITE);
      const conversation = await db.prisma.conversation.findUniqueOrThrow({
        where: { id: conversationId },
      });
      expect(conversation).toMatchObject({
        status: 'UNANSWERED',
        leadEmail: 'visitor@example.com',
      });

      // Idempotent: sending again (or a corrected email) just updates the same field.
      await lead(conversationId, { visitorId: VISITOR_A, email: 'visitor@example.com' }).expect(
        200,
      );
      await lead(conversationId, { visitorId: VISITOR_A, email: 'fixed@example.com' }).expect(200);
      await expect(
        db.prisma.conversation.findUniqueOrThrow({ where: { id: conversationId } }),
      ).resolves.toMatchObject({ leadEmail: 'fixed@example.com' });
    });

    it("404s another visitor's conversation and another tenant's bot", async () => {
      const { conversationId } = await unanswered();

      const res = await lead(conversationId, {
        visitorId: VISITOR_B,
        email: 'b@example.com',
      }).expect(404);
      expect(ApiErrorSchema.parse(res.body).error.code).toBe('NOT_FOUND');

      const other = await createWorkspace(db.prisma);
      const otherBot = await createBot(db.prisma, other.id, {
        allowedDomains: ['smilecare.example'],
      });
      await request(server())
        .post(path(`conversations/${conversationId}/lead`, otherBot.publicKey))
        .set('Origin', SITE)
        .send({ visitorId: VISITOR_A, email: 'a@example.com' })
        .expect(404);
      await expect(
        db.prisma.conversation.findUniqueOrThrow({ where: { id: conversationId } }),
      ).resolves.toMatchObject({ leadEmail: null });
    });

    it('409s an answered conversation', async () => {
      const first = await chat({ visitorId: VISITOR_A, message: CHECKUP_AR }).expect(200);
      const conversationId = eventOf(parseSse(first.text), 'meta')?.data.conversationId ?? '';

      const res = await lead(conversationId, {
        visitorId: VISITOR_A,
        email: 'a@example.com',
      }).expect(409);
      expect(ApiErrorSchema.parse(res.body).error.code).toBe('CONFLICT');
    });

    it('does not ask for an email in SAY_ONLY mode, and refuses one', async () => {
      await db.prisma.workspace.update({
        where: { id: bot.workspaceId },
        data: { fallbackMode: 'SAY_ONLY' },
      });
      const { conversationId, done } = await unanswered();
      expect(done).toMatchObject({ fallback: true, askEmail: false });

      await lead(conversationId, { visitorId: VISITOR_A, email: 'a@example.com' }).expect(409);
    });

    it('400s an invalid or over-long email and 403s a disallowed origin', async () => {
      const { conversationId } = await unanswered();
      await lead(conversationId, { visitorId: VISITOR_A, email: 'not-an-email' }).expect(400);
      await lead(conversationId, {
        visitorId: VISITOR_A,
        email: `${'a'.repeat(64)}@${'b'.repeat(186)}.com`,
      }).expect(400);
      await lead(
        conversationId,
        { visitorId: VISITOR_A, email: 'a@example.com' },
        'https://evil.example',
      ).expect(403);
    });

    it('preflights the lead route', async () => {
      await request(server())
        .options(path('conversations/c1/lead'))
        .set('Origin', SITE)
        .set('Access-Control-Request-Method', 'POST')
        .expect(204);
    });

    it('429s the 6th lead of a visitor within an hour', async () => {
      const { conversationId } = await unanswered();
      for (let i = 0; i < 5; i++) {
        await lead(conversationId, { visitorId: VISITOR_A, email: `v${i}@example.com` }).expect(
          200,
        );
      }
      const res = await lead(conversationId, {
        visitorId: VISITOR_A,
        email: 'v6@example.com',
      }).expect(429);
      expect(ApiErrorSchema.parse(res.body).error.code).toBe('RATE_LIMITED');
      expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
    });
  });
});
