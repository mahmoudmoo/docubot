// Must stay first: sets the env that ConfigModule validates when AppModule is loaded.
import '../auth/auth-env';

import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { ApiErrorSchema, WorkspaceSchema } from '@docubot/shared';

import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { CookieJar, setCookies } from '../auth/cookies';
import { useTestDatabase } from '../db';
import { createChunk, createConversation, createDocument, createMessage } from '../factories';

import type { App } from 'supertest/types';

const ORIGIN = 'http://localhost:3000';
const PASSWORD = 'correct-horse-battery';

describe('Workspace (integration)', () => {
  const db = useTestDatabase();
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;

  const get = (path: string, jar?: CookieJar) => {
    const req = request(server()).get(path);
    return jar ? req.set('Cookie', jar.header()) : req;
  };
  const del = (jar: CookieJar | undefined, body: unknown) => {
    const req = request(server()).delete('/workspace').set('Origin', ORIGIN);
    return (jar ? req.set('Cookie', jar.header()) : req).send(body as object);
  };
  const patch = (path: string, jar?: CookieJar) => {
    const req = request(server()).patch(path).set('Origin', ORIGIN);
    return jar ? req.set('Cookie', jar.header()) : req;
  };

  async function signup(email: string): Promise<CookieJar> {
    const res = await request(server())
      .post('/auth/signup')
      .set('Origin', ORIGIN)
      .send({ name: 'Clinic Owner', email, password: PASSWORD })
      .expect(201);
    return new CookieJar().store(res);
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

  describe('authentication', () => {
    it.each([
      ['GET', '/workspace', undefined],
      ['PATCH', '/workspace', { name: 'Abc' }],
      ['PATCH', '/workspace/onboarding', { step: 2 }],
    ])('%s %s without a session -> 401', async (method, path, body) => {
      const res = await request(server())
        [method === 'GET' ? 'get' : 'patch'](path)
        .set('Origin', ORIGIN)
        .send(body)
        .expect(401);
      expect(ApiErrorSchema.parse(res.body).error.code).toBe('UNAUTHORIZED');
    });

    it('PATCH from a foreign origin -> 403 (CSRF guard)', async () => {
      const jar = await signup('csrf@clinic.example');
      await request(server())
        .patch('/workspace')
        .set('Origin', 'https://evil.example')
        .set('Cookie', jar.header())
        .send({ name: 'Hacked' })
        .expect(403);
    });
  });

  describe('GET /workspace', () => {
    it('returns the current workspace without ownerId', async () => {
      const jar = await signup('owner@clinic.example');

      const res = await get('/workspace', jar).expect(200);

      expect(WorkspaceSchema.parse(res.body)).toMatchObject({
        name: null,
        website: null,
        defaultLanguage: 'AUTO',
        fallbackMode: 'ASK_EMAIL',
        onboardingStep: 1,
        onboardingCompletedAt: null,
      });
      expect(res.body).not.toHaveProperty('ownerId');
    });
  });

  describe('PATCH /workspace', () => {
    it('saves business details and normalises the website', async () => {
      const jar = await signup('owner@clinic.example');

      const res = await patch('/workspace', jar)
        .send({
          name: '  Smile Care Dental Clinic ',
          website: 'https://Smilecare.example/en/about?x=1',
          defaultLanguage: 'AR',
          fallbackMode: 'SAY_ONLY',
        })
        .expect(200);

      expect(res.body).toMatchObject({
        name: 'Smile Care Dental Clinic',
        website: 'smilecare.example',
        defaultLanguage: 'AR',
        fallbackMode: 'SAY_ONLY',
      });
      const stored = await db.prisma.workspace.findFirstOrThrow();
      expect(stored).toMatchObject({
        name: 'Smile Care Dental Clinic',
        website: 'smilecare.example',
      });
    });

    it('a blank website clears it', async () => {
      const jar = await signup('owner@clinic.example');
      await patch('/workspace', jar).send({ website: 'clinic.example' }).expect(200);

      const res = await patch('/workspace', jar).send({ website: '' }).expect(200);

      expect((res.body as { website: unknown }).website).toBeNull();
    });

    it.each([
      [{ website: 'not a domain' }],
      [{ website: 'localhost' }],
      [{ name: 'A' }],
      [{ name: 'x'.repeat(101) }],
      [{ defaultLanguage: 'FR' }],
      [{ fallbackMode: 'NOPE' }],
    ])('rejects %o with 400', async (body) => {
      const jar = await signup('owner@clinic.example');

      const res = await patch('/workspace', jar).send(body).expect(400);

      expect(ApiErrorSchema.parse(res.body).error.code).toBe('VALIDATION_ERROR');
    });

    it('ignores workspaceId, ownerId and progress fields in the body (mass assignment)', async () => {
      const mine = await signup('mine@clinic.example');
      const victim = await signup('victim@clinic.example');
      const rowOf = (email: string) =>
        db.prisma.workspace.findFirstOrThrow({ where: { owner: { email } } });
      const mineRow = await rowOf('mine@clinic.example');
      const victimRow = await rowOf('victim@clinic.example');

      await patch('/workspace', mine)
        .send({
          name: 'My Clinic',
          workspaceId: victimRow.id,
          id: victimRow.id,
          ownerId: victimRow.ownerId,
          onboardingStep: 4,
          onboardingCompletedAt: '2026-01-01T00:00:00.000Z',
        })
        .expect(200);

      const after = await db.prisma.workspace.findUniqueOrThrow({ where: { id: mineRow.id } });
      expect(after).toMatchObject({
        id: mineRow.id,
        ownerId: mineRow.ownerId,
        name: 'My Clinic',
        onboardingStep: 1,
        onboardingCompletedAt: null,
      });
      const untouched = await db.prisma.workspace.findUniqueOrThrow({
        where: { id: victimRow.id },
      });
      expect(untouched.name).toBeNull();
      // The victim's own view is unchanged too.
      const res = await get('/workspace', victim).expect(200);
      expect((res.body as { name: unknown }).name).toBeNull();
    });

    it('tenant isolation: each user only ever reads and writes their own workspace', async () => {
      const a = await signup('a@clinic.example');
      const b = await signup('b@clinic.example');

      await patch('/workspace', a).send({ name: 'Clinic A' }).expect(200);
      await patch('/workspace', b).send({ name: 'Clinic B' }).expect(200);

      expect(((await get('/workspace', a).expect(200)).body as { name: string }).name).toBe(
        'Clinic A',
      );
      expect(((await get('/workspace', b).expect(200)).body as { name: string }).name).toBe(
        'Clinic B',
      );
    });
  });

  describe('PATCH /workspace/onboarding', () => {
    it('advances one step at a time and the step shows up in /auth/me', async () => {
      const jar = await signup('owner@clinic.example');

      const res = await patch('/workspace/onboarding', jar).send({ step: 2 }).expect(200);

      expect((res.body as { onboardingStep: number }).onboardingStep).toBe(2);
      const me = await get('/auth/me', jar).expect(200);
      expect((me.body as { workspace: { onboardingStep: number } }).workspace.onboardingStep).toBe(
        2,
      );
    });

    it('rejects skipping ahead with 400 and leaves the step alone', async () => {
      const jar = await signup('owner@clinic.example');

      const res = await patch('/workspace/onboarding', jar).send({ step: 3 }).expect(400);

      expect(ApiErrorSchema.parse(res.body).error.code).toBe('BAD_REQUEST');
      expect((await db.prisma.workspace.findFirstOrThrow()).onboardingStep).toBe(1);
    });

    it('goes back, and re-sending the current step is a no-op', async () => {
      const jar = await signup('owner@clinic.example');
      await patch('/workspace/onboarding', jar).send({ step: 2 }).expect(200);
      await patch('/workspace/onboarding', jar).send({ step: 2 }).expect(200);

      const res = await patch('/workspace/onboarding', jar).send({ step: 1 }).expect(200);

      expect((res.body as { onboardingStep: number }).onboardingStep).toBe(1);
    });

    it.each([[{ step: 0 }], [{ step: 5 }], [{ step: 'two' }], [{}], [{ completed: false }]])(
      'rejects %o with 400',
      async (body) => {
        const jar = await signup('owner@clinic.example');
        await patch('/workspace/onboarding', jar).send(body).expect(400);
      },
    );

    it('completes the wizard; completing again keeps the first timestamp', async () => {
      const jar = await signup('owner@clinic.example');

      const first = await patch('/workspace/onboarding', jar).send({ completed: true }).expect(200);
      const completedAt = (first.body as { onboardingCompletedAt: string }).onboardingCompletedAt;
      expect(completedAt).toEqual(expect.any(String));

      const second = await patch('/workspace/onboarding', jar)
        .send({ completed: true })
        .expect(200);
      expect((second.body as { onboardingCompletedAt: string }).onboardingCompletedAt).toBe(
        completedAt,
      );
    });
  });

  describe('DELETE /workspace', () => {
    const NAME = 'Smile Care Dental Clinic';

    /** An owner with a named workspace that holds data in every tenant table. */
    async function populatedOwner(email: string, name: string = NAME) {
      const jar = await signup(email);
      await patch('/workspace', jar).send({ name }).expect(200);
      const workspace = await db.prisma.workspace.findFirstOrThrow({ where: { owner: { email } } });
      const bot = await db.prisma.bot.findUniqueOrThrow({ where: { workspaceId: workspace.id } });
      const document = await createDocument(db.prisma, workspace.id, { name: 'faq.txt' });
      await createChunk(db.prisma, document, { content: 'Open 9 to 5' });
      const conversation = await createConversation(db.prisma, bot);
      await createMessage(db.prisma, conversation, { content: 'Hello' });
      return { jar, workspace, bot, document };
    }

    const countAll = async () => ({
      users: await db.prisma.user.count(),
      workspaces: await db.prisma.workspace.count(),
      bots: await db.prisma.bot.count(),
      documents: await db.prisma.document.count(),
      chunks: await db.prisma.chunk.count(),
      conversations: await db.prisma.conversation.count(),
      messages: await db.prisma.message.count(),
      tokens: await db.prisma.refreshToken.count(),
    });

    it('without a session -> 401; from a foreign origin -> 403', async () => {
      await del(undefined, { confirmName: NAME }).expect(401);
      const { jar } = await populatedOwner('csrf@clinic.example');
      await request(server())
        .delete('/workspace')
        .set('Origin', 'https://evil.example')
        .set('Cookie', jar.header())
        .send({ confirmName: NAME })
        .expect(403);
      expect((await countAll()).workspaces).toBe(1);
    });

    it.each([['smile care dental clinic'], [`${NAME} `], ['Smile Care'], ['']])(
      'refuses the confirmation %j with 400 and deletes nothing',
      async (typed) => {
        const { jar } = await populatedOwner('owner@clinic.example');
        const before = await countAll();

        const res = await del(jar, { confirmName: typed }).expect(400);

        expect(ApiErrorSchema.parse(res.body).error.code).toMatch(
          /CONFIRMATION_MISMATCH|VALIDATION_ERROR/,
        );
        expect(await countAll()).toEqual(before);
      },
    );

    it('deletes every tenant row and the owner, clears cookies, and kills the old session', async () => {
      const { jar, bot, workspace } = await populatedOwner('owner@clinic.example');
      const survivor = await populatedOwner('survivor@clinic.example', 'Other Clinic');
      // An upload queues one pending ingestion job per document.
      await request(server())
        .post('/documents/text')
        .set('Origin', ORIGIN)
        .set('Cookie', jar.header())
        .send({ title: 'Parking', text: 'Free parking is available behind the clinic building.' })
        .expect(201);
      const mine = (
        await db.prisma.document.findMany({ where: { workspaceId: workspace.id } })
      ).map((d) => d.id);
      const jobsOf = (ids: string[]) =>
        db.prisma.$queryRaw<{ id: string }[]>`
          SELECT id FROM pgboss.job
          WHERE name = 'ingest-document' AND data->>'documentId' = ANY(${ids})`;
      expect((await jobsOf(mine)).length).toBeGreaterThan(0);
      const survivorDocuments = await db.prisma.document.count({
        where: { workspaceId: survivor.workspace.id },
      });

      const res = await del(jar, { confirmName: NAME }).expect(204);

      expect([...setCookies(res).values()].map((cookie) => cookie.name).sort()).toEqual([
        'access_token',
        'has_session',
        'refresh_token',
      ]);
      expect(await db.prisma.user.count({ where: { email: 'owner@clinic.example' } })).toBe(0);
      expect(await db.prisma.workspace.count({ where: { id: workspace.id } })).toBe(0);
      expect(await db.prisma.bot.count({ where: { id: bot.id } })).toBe(0);
      expect(await db.prisma.document.count({ where: { workspaceId: workspace.id } })).toBe(0);
      expect(await db.prisma.chunk.count({ where: { workspaceId: workspace.id } })).toBe(0);
      expect(await db.prisma.conversation.count({ where: { workspaceId: workspace.id } })).toBe(0);
      expect(await db.prisma.message.count({ where: { workspaceId: workspace.id } })).toBe(0);
      expect(await db.prisma.refreshToken.count({ where: { userId: workspace.ownerId } })).toBe(0);
      expect(await jobsOf(mine)).toEqual([]);
      // Another tenant is untouched.
      expect(
        await db.prisma.document.count({ where: { workspaceId: survivor.workspace.id } }),
      ).toBe(survivorDocuments);
      expect(await db.prisma.user.count({ where: { email: 'survivor@clinic.example' } })).toBe(1);

      // The old access token no longer authenticates, and the bot's public key is gone.
      await get('/auth/me', jar).expect(401);
      await request(server())
        .get(`/public/bots/${bot.publicKey}/config`)
        .set('Origin', 'https://smilecare.example')
        .expect(404);
    });

    it('deleting one workspace never touches another, even with its own confirmation name', async () => {
      const victim = await populatedOwner('victim@clinic.example');
      const attacker = await populatedOwner('attacker@clinic.example', 'Evil Clinic');
      const before = await countAll();

      await del(attacker.jar, { confirmName: 'Evil Clinic' }).expect(204);

      const after = await countAll();
      expect(after.workspaces).toBe(before.workspaces - 1);
      expect(await db.prisma.workspace.count({ where: { id: victim.workspace.id } })).toBe(1);
    });

    it('confirms an unnamed workspace with the owner email', async () => {
      const jar = await signup('nameless@clinic.example');
      await del(jar, { confirmName: 'anything' }).expect(400);
      await del(jar, { confirmName: 'nameless@clinic.example' }).expect(204);
      expect(await db.prisma.user.count()).toBe(0);
    });
  });
});
