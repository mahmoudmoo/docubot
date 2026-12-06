import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { argon2id, hash } from 'argon2';

import { generatePublicKey } from '../../src/database/seed/public-key';
import { chunkText } from '../../src/ingestion/chunker';
import {
  DEMO_BOT,
  DEMO_CONVERSATIONS,
  DEMO_DOCUMENTS,
  DEMO_OWNER,
  DEMO_WORKSPACE,
  type DemoDocument,
} from './demo-data';

import type { EmbeddingProvider } from '../../src/ai/embedding-provider';
import type { VectorRepository } from '../../src/database/vector.repository';
import type { PrismaClient } from '../../src/generated/prisma/client';

export const FIXTURES_DIR = join(__dirname, '..', 'fixtures');

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

export interface SeedDemoOptions {
  prisma: PrismaClient;
  vectors: VectorRepository;
  embedder: EmbeddingProvider;
  /** Comes from `SEED_OWNER_PASSWORD`; never hard-coded. */
  ownerPassword: string;
  /** Reference time for relative timestamps ("2 min ago"); injectable for tests. */
  now?: Date;
}

export interface SeedDemoResult {
  created: boolean;
}

interface PreparedChunk {
  content: string;
  tokenCount: number;
  embedding: number[];
}

interface PreparedDocument extends DemoDocument {
  content: string;
  chunks: PreparedChunk[];
}

const dot = (a: readonly number[], b: readonly number[]): number =>
  a.reduce((sum, value, i) => sum + value * (b.at(i) ?? 0), 0);

async function prepareDocuments(embedder: EmbeddingProvider): Promise<PreparedDocument[]> {
  return Promise.all(
    DEMO_DOCUMENTS.map(async (document) => {
      // Fixture names are compile-time constants from demo-data.ts, not user input.
      // eslint-disable-next-line security/detect-non-literal-fs-filename
      const content = await readFile(join(FIXTURES_DIR, document.fixture), 'utf8');
      // Same rules as the ingestion worker, so the demo retrieves like an uploaded copy would.
      const pieces = chunkText(content, { markdown: document.type === 'MD' });
      const embeddings = await embedder.embed(pieces.map((piece) => piece.content));
      const chunks = pieces.map((piece, i) => ({ ...piece, embedding: embeddings.at(i) ?? [] }));
      return { ...document, content, chunks };
    }),
  );
}

/**
 * Seeds the Smile Care demo (owner, workspace, bot, 5 documents with embedded chunks and the
 * conversations #1038–#1042 from the prototype).
 *
 * Idempotent: if the demo owner already exists nothing is written, and everything else is
 * written in one transaction, so a failed run leaves no half-seeded workspace behind that a
 * re-run would then skip.
 */
export async function seedDemo(options: SeedDemoOptions): Promise<SeedDemoResult> {
  const { prisma, vectors, embedder, ownerPassword } = options;
  const now = options.now ?? new Date();

  const existing = await prisma.user.findUnique({ where: { email: DEMO_OWNER.email } });
  if (existing) {
    return { created: false };
  }

  // Slow work (hashing, embedding) happens before the transaction to keep it short.
  const documents = await prepareDocuments(embedder);
  const questionEmbeddings = await embedder.embed(
    DEMO_CONVERSATIONS.map((c) => c.question),
    { task: 'query' },
  );
  const passwordHash = await hash(ownerPassword, { type: argon2id });

  await prisma.$transaction(
    async (tx) => {
      const owner = await tx.user.create({
        data: { email: DEMO_OWNER.email, name: DEMO_OWNER.name, passwordHash },
      });
      const workspace = await tx.workspace.create({
        data: {
          ...DEMO_WORKSPACE,
          ownerId: owner.id,
          onboardingStep: 4,
          onboardingCompletedAt: new Date(now.getTime() - 3 * DAY_MS),
        },
      });
      const bot = await tx.bot.create({
        data: {
          ...DEMO_BOT,
          suggestedQuestions: [...DEMO_BOT.suggestedQuestions],
          allowedDomains: [...DEMO_BOT.allowedDomains],
          workspaceId: workspace.id,
          publicKey: generatePublicKey(),
        },
      });

      const chunksByDocument = new Map<
        string,
        { documentId: string; chunkIds: string[]; chunks: PreparedChunk[] }
      >();
      for (const document of documents) {
        const created = await tx.document.create({
          data: {
            workspaceId: workspace.id,
            name: document.name,
            type: document.type,
            status: 'READY',
            content: document.content,
            sizeBytes: Buffer.byteLength(document.content, 'utf8'),
            chunkCount: document.chunks.length,
            createdAt: new Date(now.getTime() - document.addedDaysAgo * DAY_MS),
          },
        });
        const chunkIds = await vectors.insertChunks(
          document.chunks.map((chunk, index) => ({
            ...chunk,
            index,
            documentId: created.id,
            workspaceId: workspace.id,
          })),
          tx,
        );
        chunksByDocument.set(document.name, {
          documentId: created.id,
          chunkIds,
          chunks: document.chunks,
        });
      }

      for (const [i, conversation] of DEMO_CONVERSATIONS.entries()) {
        const askedAt = new Date(now.getTime() - conversation.minutesAgo * MINUTE_MS);
        const answeredAt = new Date(askedAt.getTime() + 2_000);
        const cited = conversation.sourceDocument
          ? chunksByDocument.get(conversation.sourceDocument)
          : undefined;

        // Cite the cited document's chunk closest to the question, like retrieval would.
        const sources = [];
        if (cited && conversation.sourceDocument) {
          const question = questionEmbeddings.at(i) ?? [];
          const scored = cited.chunks.map((chunk, index) => ({
            index,
            score: dot(question, chunk.embedding),
          }));
          const best = scored.reduce((a, b) => (b.score > a.score ? b : a));
          sources.push({
            documentId: cited.documentId,
            documentName: conversation.sourceDocument,
            chunkId: cited.chunkIds.at(best.index) ?? '',
            score: Number(best.score.toFixed(4)),
          });
        }

        await tx.conversation.create({
          data: {
            workspaceId: workspace.id,
            botId: bot.id,
            number: conversation.number,
            source: conversation.source,
            visitorId: `visitor-${conversation.number}`,
            language: conversation.language,
            status: conversation.status,
            hasNegativeFeedback: conversation.feedback === 'DOWN',
            leadEmail: conversation.leadEmail ?? null,
            lastMessageAt: answeredAt,
            createdAt: askedAt,
            messages: {
              create: [
                {
                  workspaceId: workspace.id,
                  role: 'USER',
                  content: conversation.question,
                  language: conversation.language,
                  createdAt: askedAt,
                },
                {
                  workspaceId: workspace.id,
                  role: 'ASSISTANT',
                  content: conversation.answer,
                  language: conversation.language,
                  fallback: conversation.fallback ?? false,
                  sources,
                  feedback: conversation.feedback ?? 'NONE',
                  latencyMs: 1_200,
                  createdAt: answeredAt,
                },
              ],
            },
          },
        });
      }
    },
    { timeout: 60_000 },
  );

  return { created: true };
}
