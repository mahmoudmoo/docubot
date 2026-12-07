import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { DEMO_BOT_PER_DAY, DEMO_BOT_PUBLIC_KEY, DEMO_VISITOR_PER_MINUTE } from '@docubot/shared';

import { DEMO_DOCUMENTS } from '../../prisma/seed/demo-data';
import {
  LIVE_DEMO_NO_LOGIN_HASH,
  LIVE_DEMO_OWNER,
  LIVE_DEMO_SUGGESTED_QUESTIONS,
  LiveDemoSeedError,
  seedLiveDemo,
  waitForIngestion,
} from '../../prisma/seed/live-demo';
import { LiveDemoEnvSchema } from '../../prisma/seed/live-demo-env';
import { PasswordHasher } from '../../src/auth/password-hasher';
import { INGEST_DOCUMENT_JOB, INGEST_JOB_OPTIONS } from '../../src/ingestion/ingestion.publisher';
import { useTestDatabase } from '../db';
import { createBot, createDocument, createUser, createWorkspace } from '../factories';

const HOST = 'docubot-web.vercel.app';
const NAMES = DEMO_DOCUMENTS.map((document) => document.name).sort();

describe('seedLiveDemo (integration)', () => {
  const db = useTestDatabase();
  let sent: { name: string; data: Record<string, unknown>; options: unknown }[];

  beforeEach(() => {
    sent = [];
  });

  const run = (overrides: Partial<Parameters<typeof seedLiveDemo>[0]> = {}) =>
    seedLiveDemo({
      prisma: db.prisma,
      queue: {
        send: (name, data, options) => {
          sent.push({ name, data, options });
          return Promise.resolve(`job-${sent.length}`);
        },
      },
      publicKey: DEMO_BOT_PUBLIC_KEY,
      allowedDomains: [HOST],
      ...overrides,
    });

  const demoWorkspace = () =>
    db.prisma.workspace.findFirstOrThrow({
      where: { owner: { email: LIVE_DEMO_OWNER.email } },
      include: { owner: true, bot: true, documents: { orderBy: { name: 'asc' } } },
    });

  const markAll = (workspaceId: string, status: 'READY' | 'PROCESSING') =>
    db.prisma.document.updateMany({ where: { workspaceId }, data: { status } });

  it('creates a no-login owner, the demo bot and five PROCESSING documents with queued jobs', async () => {
    const result = await run();

    expect(result).toMatchObject({ created: true, kept: [], removed: [] });
    expect([...result.queued].sort()).toEqual(NAMES);
    const workspace = await demoWorkspace();
    expect(workspace.owner.passwordHash).toBe(LIVE_DEMO_NO_LOGIN_HASH);
    await expect(
      new PasswordHasher().verify(workspace.owner.passwordHash, LIVE_DEMO_NO_LOGIN_HASH),
    ).resolves.toBe(false);
    expect(workspace).toMatchObject({
      name: 'Smile Care Dental Clinic',
      fallbackMode: 'ASK_EMAIL',
      defaultLanguage: 'AUTO',
      onboardingStep: 4,
    });
    expect(workspace.bot).toMatchObject({
      publicKey: DEMO_BOT_PUBLIC_KEY,
      name: 'Smile Assistant',
      suggestedQuestions: [...LIVE_DEMO_SUGGESTED_QUESTIONS],
      allowedDomains: [HOST],
      widgetVisitorPerMinute: DEMO_VISITOR_PER_MINUTE,
      widgetDailyLimit: DEMO_BOT_PER_DAY,
    });
    expect(workspace.documents.map((document) => document.name)).toEqual(NAMES);
    expect(workspace.documents.every((document) => document.status === 'PROCESSING')).toBe(true);
    expect(workspace.documents.every((document) => document.content.length > 200)).toBe(true);

    expect(sent).toHaveLength(5);
    expect(sent.every((job) => job.name === INGEST_DOCUMENT_JOB)).toBe(true);
    expect(sent.every((job) => job.options === INGEST_JOB_OPTIONS)).toBe(true);
    expect(sent.map((job) => job.data.documentId).sort()).toEqual(
      workspace.documents.map((document) => document.id).sort(),
    );
  });

  it('is idempotent: a re-run keeps ingested documents and queues nothing', async () => {
    const first = await run();
    await markAll(first.workspaceId, 'READY');
    const before = await demoWorkspace();
    sent = [];

    const second = await run();

    expect(second).toMatchObject({ created: false, queued: [], removed: [] });
    expect([...second.kept].sort()).toEqual(NAMES);
    expect(sent).toHaveLength(0);
    const after = await demoWorkspace();
    expect(after.documents.map((document) => document.id)).toEqual(
      before.documents.map((document) => document.id),
    );
    expect(await db.prisma.user.count()).toBe(1);
    expect(await db.prisma.workspace.count()).toBe(1);
  });

  it('re-queues documents still PROCESSING without creating new rows', async () => {
    await run();
    const before = await demoWorkspace();
    sent = [];

    const second = await run();

    expect(second.queued).toHaveLength(5);
    expect(sent).toHaveLength(5);
    expect((await demoWorkspace()).documents.map((document) => document.id)).toEqual(
      before.documents.map((document) => document.id),
    );
  });

  it('re-creates changed or failed documents, removes strays and restores bot settings', async () => {
    const first = await run();
    await markAll(first.workspaceId, 'READY');
    await db.prisma.document.updateMany({
      where: { workspaceId: first.workspaceId, name: 'faq.txt' },
      data: { status: 'FAILED', error: 'TIMEOUT' },
    });
    await createDocument(db.prisma, first.workspaceId, { name: 'stray.txt' });
    await db.prisma.bot.update({
      where: { workspaceId: first.workspaceId },
      data: { allowedDomains: ['evil.example'], widgetDailyLimit: null },
    });
    sent = [];

    const second = await run({
      readFixture: (fixture) =>
        fixture === 'prices-2026.txt'
          ? Promise.resolve('Prices changed: check-up 400 EGP.')
          : readReal(fixture),
    });

    expect([...second.queued].sort()).toEqual(['faq.txt', 'prices-2026.pdf']);
    expect([...second.removed].sort()).toEqual(['faq.txt', 'prices-2026.pdf', 'stray.txt']);
    expect(second.kept).toHaveLength(3);
    const workspace = await demoWorkspace();
    expect(workspace.documents.map((document) => document.name)).toEqual(NAMES);
    expect(workspace.documents.find((d) => d.name === 'prices-2026.pdf')).toMatchObject({
      status: 'PROCESSING',
      content: 'Prices changed: check-up 400 EGP.',
    });
    expect(workspace.bot).toMatchObject({ allowedDomains: [HOST], widgetDailyLimit: 500 });
  });

  it('never touches other workspaces', async () => {
    const other = await createWorkspace(db.prisma, { name: 'Someone else' });
    await createBot(db.prisma, other.id, { allowedDomains: ['clinic.example'] });
    const otherDocument = await createDocument(db.prisma, other.id, { name: 'faq.txt' });

    await run();
    await run();

    expect(await db.prisma.document.findUnique({ where: { id: otherDocument.id } })).toMatchObject({
      status: 'READY',
      workspaceId: other.id,
    });
    expect(await db.prisma.bot.findUnique({ where: { workspaceId: other.id } })).toMatchObject({
      allowedDomains: ['clinic.example'],
      widgetDailyLimit: null,
    });
    expect(await db.prisma.workspace.findUnique({ where: { id: other.id } })).toMatchObject({
      name: 'Someone else',
    });
  });

  it('refuses to adopt an account someone registered with the demo email', async () => {
    const owner = await createUser(db.prisma, { email: LIVE_DEMO_OWNER.email });
    const workspace = await createWorkspace(db.prisma, { ownerId: owner.id });

    await expect(run()).rejects.toThrow(LiveDemoSeedError);

    expect(await db.prisma.bot.count()).toBe(0);
    expect(await db.prisma.document.count({ where: { workspaceId: workspace.id } })).toBe(0);
    expect(sent).toHaveLength(0);
  });

  it('refuses when the demo key belongs to another workspace', async () => {
    const other = await createWorkspace(db.prisma);
    await db.prisma.bot.create({
      data: {
        workspaceId: other.id,
        publicKey: DEMO_BOT_PUBLIC_KEY,
        name: 'Other',
        welcomeMessage: 'Hi',
        color: '#4F46E5',
        suggestedQuestions: [],
        allowedDomains: ['other.example'],
      },
    });

    await expect(run()).rejects.toThrow('another workspace');

    expect(await db.prisma.user.count({ where: { email: LIVE_DEMO_OWNER.email } })).toBe(0);
    expect(sent).toHaveLength(0);
  });

  it.each([
    ['a malformed key', { publicKey: 'bot_short' }],
    ['no allowed domain', { allowedDomains: [] }],
    ['an invalid domain', { allowedDomains: ['not a host'] }],
  ])('rejects %s before writing anything', async (_label, overrides) => {
    await expect(run(overrides)).rejects.toThrow(LiveDemoSeedError);
    expect(await db.prisma.user.count()).toBe(0);
  });

  describe('waitForIngestion', () => {
    it('drains until no document is PROCESSING and reports every status', async () => {
      const { workspaceId } = await run();
      const drain = jest.fn(async () => {
        await markAll(workspaceId, 'READY');
      });

      const statuses = await waitForIngestion({
        prisma: db.prisma,
        workspaceId,
        drain,
        timeoutMs: 60_000,
        sleep: () => Promise.resolve(),
      });

      expect(drain).toHaveBeenCalledTimes(1);
      expect(Object.keys(statuses)).toEqual(NAMES);
      expect(new Set(Object.values(statuses))).toEqual(new Set(['READY']));
    });

    it('keeps draining (with pauses) while jobs wait for a retry, then gives up at the deadline', async () => {
      const { workspaceId } = await run();
      let clock = 0;
      const sleep = jest.fn((ms: number) => {
        clock += ms;
        return Promise.resolve();
      });
      const drain = jest.fn(() => Promise.resolve());

      const statuses = await waitForIngestion({
        prisma: db.prisma,
        workspaceId,
        drain,
        timeoutMs: 25_000,
        pauseMs: 10_000,
        sleep,
        now: () => clock,
      });

      expect(drain).toHaveBeenCalledTimes(3);
      expect(sleep).toHaveBeenCalledWith(10_000);
      expect(Object.values(statuses)).toContain('PROCESSING');
    });

    it('does not drain when nothing is PROCESSING', async () => {
      const { workspaceId } = await run();
      await markAll(workspaceId, 'READY');
      const drain = jest.fn(() => Promise.resolve());

      await waitForIngestion({ prisma: db.prisma, workspaceId, drain, timeoutMs: 1_000 });

      expect(drain).not.toHaveBeenCalled();
    });
  });
});

describe('LiveDemoEnvSchema', () => {
  const DATABASE_URL = 'postgresql://user:pw@localhost:5432/db';

  it('defaults to the shared demo key and the production web host, without draining', () => {
    // GitHub Actions passes unset secrets and variables as "".
    expect(
      LiveDemoEnvSchema.parse({ DATABASE_URL, DEMO_BOT_PUBLIC_KEY: '', CRON_SECRET: '' }),
    ).toEqual({
      DATABASE_URL,
      DEMO_BOT_PUBLIC_KEY,
      DEMO_ALLOWED_DOMAINS: ['docubot-web.vercel.app'],
      DEMO_DRAIN_TIMEOUT_SECONDS: 600,
    });
  });

  it('reads overrides and a comma-separated domain list', () => {
    expect(
      LiveDemoEnvSchema.parse({
        DATABASE_URL,
        DEMO_BOT_PUBLIC_KEY: ' bot_ABCDEFGHijkl1234 ',
        DEMO_ALLOWED_DOMAINS: 'demo.example, www.demo.example,',
        DEMO_DRAIN_URL: 'https://api.example/internal/ingestion/drain',
        CRON_SECRET: 's'.repeat(16),
        DEMO_DRAIN_TIMEOUT_SECONDS: '90',
      }),
    ).toMatchObject({
      DEMO_BOT_PUBLIC_KEY: 'bot_ABCDEFGHijkl1234',
      DEMO_ALLOWED_DOMAINS: ['demo.example', 'www.demo.example'],
      DEMO_DRAIN_TIMEOUT_SECONDS: 90,
    });
  });

  it('refuses a drain URL without the cron secret, and a non-Postgres URL', () => {
    expect(
      LiveDemoEnvSchema.safeParse({ DATABASE_URL, DEMO_DRAIN_URL: 'https://api.example/drain' })
        .success,
    ).toBe(false);
    expect(LiveDemoEnvSchema.safeParse({ DATABASE_URL: 'https://example.com' }).success).toBe(
      false,
    );
  });
});

function readReal(fixture: string): Promise<string> {
  // Test-only: fixture names come from demo-data.ts.
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  return readFile(join(__dirname, '..', '..', 'prisma', 'fixtures', fixture), 'utf8');
}
