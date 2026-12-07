import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import {
  BOT_PUBLIC_KEY_PATTERN,
  DEMO_BOT_PER_DAY,
  DEMO_VISITOR_PER_MINUTE,
  normalizeAllowedDomain,
} from '@docubot/shared';

import {
  INGEST_DOCUMENT_JOB,
  INGEST_JOB_OPTIONS,
  type IngestDocumentJob,
} from '../../src/ingestion/ingestion.publisher';
import { DEMO_BOT, DEMO_DOCUMENTS, DEMO_WORKSPACE, type DemoDocument } from './demo-data';

import type { DocumentStatus, PrismaClient } from '../../src/generated/prisma/client';
import type { JobQueue } from '../../src/queue/job-queue';

const FIXTURES_DIR = join(__dirname, '..', 'fixtures');

/**
 * Owner of the public live demo workspace (DOC-24). Separate from the local/E2E demo owner
 * (`DEMO_OWNER`), so the two seeds never touch each other's workspace.
 */
export const LIVE_DEMO_OWNER = {
  email: 'live-demo@smilecare.example',
  name: 'Smile Care (live demo)',
} as const;

/**
 * Stored instead of a password hash: not a valid argon2 string, so `PasswordHasher.verify`
 * returns false for every password and nobody can log in to the demo workspace (there is no
 * password to leak or rotate). It is also the seed's proof of ownership: signup always stores a
 * real argon2 hash, so an account someone registered with the demo email can never carry this
 * value, and the seed refuses to touch it.
 */
export const LIVE_DEMO_NO_LOGIN_HASH = '!no-login:docubot-live-demo';

/**
 * Suggested questions of the live demo bot: the prototype's, except that the English one is an
 * FAQ question verbatim. Real Gemini answers either; the lexical fake provider of the E2E suite
 * only clears the 0.60 threshold on a near-verbatim question, and the E2E journey clicks it.
 */
export const LIVE_DEMO_SUGGESTED_QUESTIONS = [
  'الكشف بكام؟',
  'بتقبلوا تأمين إيه؟',
  'Is the clinic open on Friday?',
] as const;

export class LiveDemoSeedError extends Error {
  override readonly name = 'LiveDemoSeedError';
}

export interface SeedLiveDemoOptions {
  prisma: PrismaClient;
  /** Where ingestion jobs go (pg-boss); the deployed API's worker embeds them. */
  queue: Pick<JobQueue, 'send'>;
  /** The demo bot's public key; must equal the key the web app was built with. */
  publicKey: string;
  /** Hosts the widget may run on (the production web host). */
  allowedDomains: readonly string[];
  /** Reads a fixture's text; injectable for tests. */
  readFixture?: (fixture: string) => Promise<string>;
}

export interface SeedLiveDemoResult {
  workspaceId: string;
  /** True on the first run (owner, workspace and bot were created). */
  created: boolean;
  /** Documents already ingested (or being ingested) with the current fixture text. */
  kept: string[];
  /** Documents handed to the ingestion queue in this run. */
  queued: string[];
  /** Documents deleted because they are no longer fixtures or their text changed. */
  removed: string[];
}

interface Fixture extends DemoDocument {
  content: string;
}

const readFixtureFile = (fixture: string): Promise<string> =>
  // Fixture names are compile-time constants from demo-data.ts, not user input.
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  readFile(join(FIXTURES_DIR, fixture), 'utf8');

function validate(publicKey: string, allowedDomains: readonly string[]): string[] {
  if (!BOT_PUBLIC_KEY_PATTERN.test(publicKey)) {
    throw new LiveDemoSeedError('The demo public key must look like bot_ + 16 letters/digits');
  }
  const hosts = allowedDomains.map((domain) => normalizeAllowedDomain(domain));
  if (hosts.length === 0 || hosts.some((host) => host === null)) {
    throw new LiveDemoSeedError('Allowed domains must be one or more valid hostnames');
  }
  return [...new Set(hosts as string[])];
}

/** A kept document must have exactly the fixture's text and not have failed. */
const isCurrent = (existing: { content: string; status: DocumentStatus }, fixture: Fixture) =>
  existing.status !== 'FAILED' && existing.content === fixture.content;

/**
 * Creates or updates the public live demo (DOC-24): one workspace with the Smile Care bot and the
 * five clinic documents. Safe to run against production, any number of times:
 *
 * - **Only the demo workspace is ever written.** It is found through {@link LIVE_DEMO_OWNER},
 *   and the run stops before writing anything if that email belongs to a real account, or if the
 *   demo key belongs to another workspace's bot.
 * - **Idempotent.** Unchanged documents are kept with their chunks; only new, changed or failed
 *   ones are re-created, so a re-run costs no embeddings.
 * - **No AI key needed here.** Documents are stored as `PROCESSING` and queued as
 *   `ingest-document` jobs, exactly like an upload; the deployed API's worker embeds them with
 *   the real provider. Documents still `PROCESSING` are queued again (a duplicate job is skipped
 *   by the worker), so a run interrupted before enqueuing heals on the next run.
 */
export async function seedLiveDemo(options: SeedLiveDemoOptions): Promise<SeedLiveDemoResult> {
  const { prisma, queue, publicKey } = options;
  const allowedDomains = validate(publicKey, options.allowedDomains);
  const readFixture = options.readFixture ?? readFixtureFile;
  const fixtures: Fixture[] = await Promise.all(
    DEMO_DOCUMENTS.map(async (document) => ({
      ...document,
      content: await readFixture(document.fixture),
    })),
  );

  const botData = {
    publicKey,
    name: DEMO_BOT.name,
    welcomeMessage: DEMO_BOT.welcomeMessage,
    color: DEMO_BOT.color,
    suggestedQuestions: [...LIVE_DEMO_SUGGESTED_QUESTIONS],
    allowedDomains,
    widgetVisitorPerMinute: DEMO_VISITOR_PER_MINUTE,
    widgetDailyLimit: DEMO_BOT_PER_DAY,
  };
  const workspaceData = {
    ...DEMO_WORKSPACE,
    defaultLanguage: 'AUTO' as const,
    fallbackMode: 'ASK_EMAIL' as const,
  };

  const outcome = await prisma.$transaction(async (tx) => {
    const owner = await tx.user.findUnique({
      where: { email: LIVE_DEMO_OWNER.email },
      select: { id: true, passwordHash: true, workspace: { select: { id: true } } },
    });
    if (owner && owner.passwordHash !== LIVE_DEMO_NO_LOGIN_HASH) {
      throw new LiveDemoSeedError(
        `${LIVE_DEMO_OWNER.email} belongs to an account the seed did not create; nothing was changed`,
      );
    }
    const keyHolder = await tx.bot.findUnique({
      where: { publicKey },
      select: { workspaceId: true },
    });
    if (keyHolder && keyHolder.workspaceId !== owner?.workspace?.id) {
      throw new LiveDemoSeedError(
        'The demo public key belongs to another workspace; nothing was changed',
      );
    }

    const ownerId =
      owner?.id ??
      (
        await tx.user.create({
          data: { ...LIVE_DEMO_OWNER, passwordHash: LIVE_DEMO_NO_LOGIN_HASH },
          select: { id: true },
        })
      ).id;
    const workspace = await tx.workspace.upsert({
      where: { ownerId },
      create: {
        ...workspaceData,
        ownerId,
        onboardingStep: 4,
        onboardingCompletedAt: new Date(),
      },
      update: workspaceData,
      select: { id: true },
    });
    await tx.bot.upsert({
      where: { workspaceId: workspace.id },
      create: { ...botData, workspaceId: workspace.id },
      update: botData,
    });

    const existing = await tx.document.findMany({
      where: { workspaceId: workspace.id },
      select: { id: true, name: true, content: true, status: true },
    });
    const byName = new Map(existing.map((document) => [document.name, document]));
    const fixtureByName = new Map(fixtures.map((fixture) => [fixture.name, fixture]));

    const kept: string[] = [];
    const removed: string[] = [];
    const toQueue: { id: string; name: string }[] = [];
    const stale = existing.filter((document) => {
      const fixture = fixtureByName.get(document.name);
      return fixture === undefined || !isCurrent(document, fixture);
    });
    if (stale.length > 0) {
      // Chunks go with their document (ON DELETE CASCADE). Scoped to the demo workspace.
      await tx.document.deleteMany({
        where: { workspaceId: workspace.id, id: { in: stale.map((document) => document.id) } },
      });
      removed.push(...stale.map((document) => document.name));
    }

    for (const fixture of fixtures) {
      const current = byName.get(fixture.name);
      if (current && isCurrent(current, fixture)) {
        kept.push(fixture.name);
        if (current.status === 'PROCESSING') {
          toQueue.push({ id: current.id, name: fixture.name });
        }
        continue;
      }
      const created = await tx.document.create({
        data: {
          workspaceId: workspace.id,
          name: fixture.name,
          type: fixture.type,
          status: 'PROCESSING',
          content: fixture.content,
          sizeBytes: Buffer.byteLength(fixture.content, 'utf8'),
        },
        select: { id: true },
      });
      toQueue.push({ id: created.id, name: fixture.name });
    }

    return { workspaceId: workspace.id, created: owner === null, kept, removed, toQueue };
  });

  // After the commit, like an upload: a job must never point at a row that was rolled back.
  for (const document of outcome.toQueue) {
    const job: IngestDocumentJob = { documentId: document.id };
    await queue.send(INGEST_DOCUMENT_JOB, { ...job }, INGEST_JOB_OPTIONS);
  }

  return {
    workspaceId: outcome.workspaceId,
    created: outcome.created,
    kept: outcome.kept,
    queued: outcome.toQueue.map((document) => document.name),
    removed: outcome.removed,
  };
}

export interface WaitForIngestionOptions {
  prisma: PrismaClient;
  workspaceId: string;
  /** Asks the deployed API to process due ingestion jobs (one drain call). */
  drain: () => Promise<void>;
  timeoutMs: number;
  /** Pause between drains while jobs wait for a retry; injectable for tests. */
  sleep?: (ms: number) => Promise<void>;
  pauseMs?: number;
  now?: () => number;
}

export type DocumentStatuses = Record<string, DocumentStatus>;

/**
 * Drains the ingestion queue until no demo document is `PROCESSING` (or the time is up) and
 * returns every demo document's status. Only reads the demo workspace.
 */
export async function waitForIngestion(
  options: WaitForIngestionOptions,
): Promise<DocumentStatuses> {
  const { prisma, workspaceId, drain, timeoutMs } = options;
  const sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const now = options.now ?? Date.now;
  const deadline = now() + timeoutMs;

  const statuses = async (): Promise<DocumentStatuses> => {
    const documents = await prisma.document.findMany({
      where: { workspaceId },
      select: { name: true, status: true },
      orderBy: { name: 'asc' },
    });
    return Object.fromEntries(documents.map((document) => [document.name, document.status]));
  };

  let current = await statuses();
  while (Object.values(current).includes('PROCESSING') && now() < deadline) {
    await drain();
    current = await statuses();
    if (Object.values(current).includes('PROCESSING')) {
      // Failed attempts are retried with backoff (10 s → 20 s → 40 s): give them time.
      await sleep(options.pauseMs ?? 10_000);
    }
  }
  return current;
}
