// Must stay first: sets the env that ConfigModule validates when AppModule is loaded.
import '../auth/auth-env';

import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import {
  ApiErrorSchema,
  ConversationCountsSchema,
  ConversationDetailSchema,
  ConversationListSchema,
  ConversationMessageSchema,
} from '@docubot/shared';

import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { CookieJar } from '../auth/cookies';
import { useTestDatabase } from '../db';
import { createConversation, createMessage } from '../factories';

import type { App } from 'supertest/types';

const ORIGIN = 'http://localhost:3000';

describe('conversations API (integration)', () => {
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

  const get = (jar: CookieJar, path: string) =>
    request(server()).get(path).set('Cookie', jar.header());
  const rate = (jar: CookieJar, id: string, body: unknown) =>
    request(server())
      .patch(`/messages/${id}/feedback`)
      .set('Origin', ORIGIN)
      .set('Cookie', jar.header())
      .send(body as object);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  /** Conversation with a visitor question and an assistant answer. */
  async function seedConversation(
    bot: { id: string; workspaceId: string },
    overrides: Parameters<typeof createConversation>[2] = {},
    question = 'What are your hours?',
  ) {
    const conversation = await createConversation(db.prisma, bot, overrides);
    const q = await createMessage(db.prisma, conversation, { role: 'USER', content: question });
    const a = await createMessage(db.prisma, conversation, { role: 'ASSISTANT', content: 'Nine.' });
    return { conversation, question: q, answer: a };
  }

  it('requires authentication', async () => {
    await request(server()).get('/conversations').expect(401);
    await request(server()).get('/conversations/counts').expect(401);
    await request(server()).get('/conversations/abc').expect(401);
    await request(server())
      .patch('/messages/abc/feedback')
      .set('Origin', ORIGIN)
      .send({ feedback: 'UP' })
      .expect(401);
  });

  it('lists the filtered sets of conversations, newest activity first', async () => {
    const { jar, bot } = await signup('filters@clinic.example');
    const base = Date.UTC(2026, 11, 1);
    const plain = await seedConversation(bot, { lastMessageAt: new Date(base + 1000) }, 'plain');
    const unanswered = await seedConversation(
      bot,
      { status: 'UNANSWERED', lastMessageAt: new Date(base + 2000) },
      'unanswered',
    );
    const negative = await seedConversation(
      bot,
      { lastMessageAt: new Date(base + 3000) },
      'negative',
    );
    await rate(jar, negative.answer.id, { feedback: 'DOWN' }).expect(200);

    const all = ConversationListSchema.parse((await get(jar, '/conversations').expect(200)).body);
    expect(all.items.map((i) => i.id)).toEqual([
      negative.conversation.id,
      unanswered.conversation.id,
      plain.conversation.id,
    ]);
    expect(all.items[0]).toMatchObject({
      firstQuestion: 'negative',
      hasNegativeFeedback: true,
      displayNumber: `#${negative.conversation.number}`,
      language: 'en',
    });
    expect(all.nextCursor).toBeNull();

    const onlyUnanswered = ConversationListSchema.parse(
      (await get(jar, '/conversations?filter=unanswered').expect(200)).body,
    );
    expect(onlyUnanswered.items.map((i) => i.id)).toEqual([unanswered.conversation.id]);

    const onlyNegative = ConversationListSchema.parse(
      (await get(jar, '/conversations?filter=negative').expect(200)).body,
    );
    expect(onlyNegative.items.map((i) => i.id)).toEqual([negative.conversation.id]);
  });

  it('counts conversations per filter, only for the own workspace', async () => {
    const { jar, bot } = await signup('counts@clinic.example');
    const other = await signup('counts-other@clinic.example');
    await seedConversation(bot);
    await seedConversation(bot, { status: 'UNANSWERED' });
    const negative = await seedConversation(bot);
    await rate(jar, negative.answer.id, { feedback: 'DOWN' }).expect(200);
    await seedConversation(other.bot, { status: 'UNANSWERED' });

    const counts = ConversationCountsSchema.parse(
      (await get(jar, '/conversations/counts').expect(200)).body,
    );
    expect(counts).toEqual({ all: 3, unanswered: 1, negative: 1 });
  });

  it('paginates stably, including conversations with the same lastMessageAt', async () => {
    const { jar, bot } = await signup('pages@clinic.example');
    const same = new Date(Date.UTC(2026, 11, 1));
    const ids: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      const { conversation } = await seedConversation(bot, { lastMessageAt: same }, `q${i}`);
      ids.push(conversation.id);
    }

    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const query = `/conversations?limit=2${cursor ? `&cursor=${cursor}` : ''}`;
      const page = ConversationListSchema.parse((await get(jar, query).expect(200)).body);
      expect(page.items.length).toBeLessThanOrEqual(2);
      seen.push(...page.items.map((i) => i.id));
      cursor = page.nextCursor;
      pages += 1;
    } while (cursor !== null);

    expect(pages).toBe(3);
    expect(seen).toEqual([...ids].sort().reverse());
  });

  it('rejects a malformed cursor, filter or limit with 400', async () => {
    const { jar } = await signup('bad@clinic.example');

    for (const query of ['cursor=garbage', 'filter=bogus', 'limit=0', 'limit=500']) {
      const res = await get(jar, `/conversations?${query}`).expect(400);
      expect(ApiErrorSchema.safeParse(res.body).success).toBe(true);
    }
  });

  it('returns a conversation with messages oldest first and the lead email', async () => {
    const { jar, bot } = await signup('detail@clinic.example');
    const { conversation, question, answer } = await seedConversation(bot);
    await db.prisma.conversation.update({
      where: { id: conversation.id },
      data: { leadEmail: 'lead@example.com' },
    });

    const res = await get(jar, `/conversations/${conversation.id}`).expect(200);
    const detail = ConversationDetailSchema.parse(res.body);

    expect(detail.leadEmail).toBe('lead@example.com');
    expect(detail.messages.map((m) => m.id)).toEqual([question.id, answer.id]);
  });

  it('hides another workspace conversations and messages behind 404', async () => {
    const a = await signup('tenant-a@clinic.example');
    const b = await signup('tenant-b@clinic.example');
    const mine = await seedConversation(a.bot);

    await get(b.jar, `/conversations/${mine.conversation.id}`).expect(404);
    await rate(b.jar, mine.answer.id, { feedback: 'DOWN' }).expect(404);
    const list = ConversationListSchema.parse(
      (await get(b.jar, '/conversations').expect(200)).body,
    );
    expect(list.items).toEqual([]);
    const untouched = await db.prisma.message.findUniqueOrThrow({ where: { id: mine.answer.id } });
    expect(untouched.feedback).toBe('NONE');
  });

  describe('PATCH /messages/:id/feedback', () => {
    it('rates, is idempotent, and recomputes hasNegativeFeedback', async () => {
      const { jar, bot } = await signup('feedback@clinic.example');
      const { conversation, answer } = await seedConversation(bot);
      const second = await createMessage(db.prisma, conversation, { role: 'ASSISTANT' });
      const flag = async () =>
        (await db.prisma.conversation.findUniqueOrThrow({ where: { id: conversation.id } }))
          .hasNegativeFeedback;

      const up = await rate(jar, answer.id, { feedback: 'UP' }).expect(200);
      expect(ConversationMessageSchema.parse(up.body).feedback).toBe('UP');
      expect(await flag()).toBe(false);

      await rate(jar, answer.id, { feedback: 'DOWN' }).expect(200);
      await rate(jar, answer.id, { feedback: 'DOWN' }).expect(200);
      expect(await flag()).toBe(true);

      await rate(jar, second.id, { feedback: 'DOWN' }).expect(200);
      await rate(jar, answer.id, { feedback: 'NONE' }).expect(200);
      expect(await flag()).toBe(true);

      await rate(jar, second.id, { feedback: 'UP' }).expect(200);
      expect(await flag()).toBe(false);
    });

    it('rejects rating a visitor question (400) and an invalid body (400)', async () => {
      const { jar, bot } = await signup('rules@clinic.example');
      const { question, answer } = await seedConversation(bot);

      const res = await rate(jar, question.id, { feedback: 'UP' }).expect(400);
      expect(ApiErrorSchema.safeParse(res.body).success).toBe(true);
      await rate(jar, answer.id, { feedback: 'MEH' }).expect(400);
      await rate(jar, answer.id, {}).expect(400);
      await rate(jar, 'does-not-exist', { feedback: 'UP' }).expect(404);
    });
  });

  it('numbers conversations sequentially per workspace, independently of other workspaces', async () => {
    const a = await signup('num-a@clinic.example');
    const b = await signup('num-b@clinic.example');
    const ask = (jar: CookieJar) =>
      request(server())
        .post('/chat/playground')
        .set('Origin', ORIGIN)
        .set('Cookie', jar.header())
        .send({ message: 'Do you do hair transplants?' })
        .expect(200);

    await ask(a.jar);
    await ask(b.jar);
    await ask(a.jar);

    const numbers = async (jar: CookieJar) =>
      ConversationListSchema.parse((await get(jar, '/conversations').expect(200)).body)
        .items.map((i) => i.displayNumber)
        .sort();
    expect(await numbers(a.jar)).toEqual(['#1001', '#1002']);
    expect(await numbers(b.jar)).toEqual(['#1001']);

    // The engine's fallback answer marks the conversation for review.
    const unanswered = ConversationListSchema.parse(
      (await get(a.jar, '/conversations?filter=unanswered').expect(200)).body,
    );
    expect(unanswered.items).toHaveLength(2);
  });
});
