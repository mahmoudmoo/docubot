import { useTestDatabase } from '../db';
import { createBot, createUser, createWorkspace } from '../factories';

describe('migrations (integration)', () => {
  const db = useTestDatabase();

  it('creates every model table on an empty database', async () => {
    const rows = await db.prisma.$queryRaw<{ tablename: string }[]>`
      SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`;

    expect(rows.map((row) => row.tablename)).toEqual([
      'Bot',
      'Chunk',
      'Conversation',
      'Document',
      'Message',
      'RateLimitBucket',
      'RefreshToken',
      'User',
      'Workspace',
      '_prisma_migrations',
    ]);
  });

  it('enables the pgvector extension', async () => {
    const rows = await db.prisma.$queryRaw<{ extname: string }[]>`
      SELECT extname FROM pg_extension WHERE extname = 'vector'`;

    expect(rows).toHaveLength(1);
  });

  it('creates the HNSW cosine index on Chunk.embedding', async () => {
    const rows = await db.prisma.$queryRaw<{ indexdef: string }[]>`
      SELECT indexdef FROM pg_indexes WHERE tablename = 'Chunk' AND indexname = 'Chunk_embedding_hnsw_idx'`;

    expect(rows[0]?.indexdef).toContain('USING hnsw (embedding vector_cosine_ops)');
  });

  it('has workspaceId on every tenant table', async () => {
    const rows = await db.prisma.$queryRaw<{ table_name: string }[]>`
      SELECT table_name FROM information_schema.columns
      WHERE table_schema = 'public' AND column_name = 'workspaceId' ORDER BY table_name`;

    expect(rows.map((row) => row.table_name)).toEqual([
      'Bot',
      'Chunk',
      'Conversation',
      'Document',
      'Message',
    ]);
  });

  describe('check constraints', () => {
    it('rejects an email that is not lower-cased', async () => {
      await expect(createUser(db.prisma, { email: 'Owner@Test.example' })).rejects.toThrow(
        /User_email_lowercase_check/,
      );
    });

    it('rejects an onboarding step outside 1–4', async () => {
      await expect(createWorkspace(db.prisma, { onboardingStep: 5 })).rejects.toThrow(
        /Workspace_onboardingStep_check/,
      );
    });

    it('rejects a bot colour that is not #RRGGBB', async () => {
      const workspace = await createWorkspace(db.prisma);

      await expect(
        createBot(db.prisma, workspace.id, { color: 'red;background:url(x)' }),
      ).rejects.toThrow(/Bot_color_hex_check/);
    });

    it('rejects a similarity threshold outside [0, 1]', async () => {
      const workspace = await createWorkspace(db.prisma);

      await expect(
        createBot(db.prisma, workspace.id, { similarityThreshold: 1.5 }),
      ).rejects.toThrow(/Bot_similarityThreshold_range_check/);
    });

    it('rejects a malformed public key', async () => {
      const workspace = await createWorkspace(db.prisma);
      const bot = await createBot(db.prisma, workspace.id);

      await expect(
        db.prisma.bot.update({ where: { id: bot.id }, data: { publicKey: 'bot_short' } }),
      ).rejects.toThrow(/Bot_publicKey_format_check/);
    });
  });
});
