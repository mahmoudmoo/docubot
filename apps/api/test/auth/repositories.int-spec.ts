import { RefreshTokenRepository } from '../../src/auth/refresh-token.repository';
import { RateLimitRepository } from '../../src/common/throttler/rate-limit.repository';
import { EmailTakenError, UsersRepository } from '../../src/users/users.repository';
import { useTestDatabase } from '../db';
import { createUser } from '../factories';

import type { PrismaService } from '../../src/database/prisma.service';

const bot = {
  publicKey: 'bot_AAAAAAAAAAAAAAAA',
  name: 'Assistant',
  welcomeMessage: 'Hi',
  color: '#4F46E5',
};

describe('auth repositories (integration)', () => {
  const db = useTestDatabase();
  const prisma = () => db.prisma as unknown as PrismaService;

  describe('UsersRepository', () => {
    it('creates user + workspace + bot atomically and reads them back by email and id', async () => {
      const users = new UsersRepository(prisma());

      const created = await users.createAccount({
        name: 'Mona',
        email: 'mona@clinic.example',
        passwordHash: 'hash',
        bot,
      });

      expect(created.workspace).toMatchObject({ onboardingStep: 1, onboardingCompletedAt: null });
      expect(await users.findByEmail('mona@clinic.example')).toEqual(created);
      expect(await users.findById(created.id)).toEqual(created);
      const bots = await db.prisma.bot.findMany({ where: { workspace: { ownerId: created.id } } });
      expect(bots).toHaveLength(1);
    });

    it('throws EmailTakenError on a duplicate and leaves no partial rows', async () => {
      const users = new UsersRepository(prisma());
      await users.createAccount({ name: 'A', email: 'a@b.example', passwordHash: 'h', bot });

      await expect(
        users.createAccount({
          name: 'B',
          email: 'a@b.example',
          passwordHash: 'h',
          bot: { ...bot, publicKey: 'bot_BBBBBBBBBBBBBBBB' },
        }),
      ).rejects.toBeInstanceOf(EmailTakenError);
      expect(await db.prisma.workspace.count()).toBe(1);
      expect(await db.prisma.bot.count()).toBe(1);
    });
  });

  describe('RefreshTokenRepository', () => {
    it('lets exactly one of two concurrent rotations of the same token win', async () => {
      const tokens = new RefreshTokenRepository(prisma());
      const user = await createUser(db.prisma);
      const expiresAt = new Date(Date.now() + 60_000);
      const original = await tokens.create({ userId: user.id, tokenHash: 'h0', expiresAt });

      const results = await Promise.all([
        tokens.rotate(original.id, { userId: user.id, tokenHash: 'h1', expiresAt }),
        tokens.rotate(original.id, { userId: user.id, tokenHash: 'h2', expiresAt }),
      ]);

      expect(results.filter((result) => result !== null)).toHaveLength(1);
      // The loser's new token was rolled back.
      expect(await db.prisma.refreshToken.count()).toBe(2);
      const old = await db.prisma.refreshToken.findUniqueOrThrow({ where: { id: original.id } });
      expect(old.revokedAt).not.toBeNull();
      expect(old.replacedById).toBe(results.find((result) => result !== null)?.id);
    });

    it('revokes every live token of one user only', async () => {
      const tokens = new RefreshTokenRepository(prisma());
      const [alice, bob] = [await createUser(db.prisma), await createUser(db.prisma)];
      const expiresAt = new Date(Date.now() + 60_000);
      await tokens.create({ userId: alice.id, tokenHash: 'a1', expiresAt });
      await tokens.create({ userId: alice.id, tokenHash: 'a2', expiresAt });
      await tokens.create({ userId: bob.id, tokenHash: 'b1', expiresAt });

      await expect(tokens.revokeAllForUser(alice.id)).resolves.toBe(2);
      expect((await tokens.findByHash('b1'))?.revokedAt).toBeNull();
    });
  });

  describe('RateLimitRepository', () => {
    it('never loses a hit under concurrency', async () => {
      const limits = new RateLimitRepository(prisma());

      await Promise.all(Array.from({ length: 20 }, () => limits.hit('k', 60_000)));

      expect(
        (await db.prisma.rateLimitBucket.findUniqueOrThrow({ where: { key: 'k' } })).hits,
      ).toBe(20);
    });

    it('restarts an expired window at 1 and sweeps old windows', async () => {
      const limits = new RateLimitRepository(prisma());
      await db.prisma.rateLimitBucket.create({
        data: { key: 'old', hits: 9, expiresAt: new Date(Date.now() - 1000) },
      });

      const window = await limits.hit('old', 60_000);
      expect(window.hits).toBe(1);
      expect(window.expiresAt.getTime()).toBeGreaterThan(Date.now());

      await db.prisma.rateLimitBucket.create({
        data: { key: 'stale', hits: 1, expiresAt: new Date(Date.now() - 1000) },
      });
      await expect(limits.deleteExpired(new Date())).resolves.toBe(1);
    });
  });
});
