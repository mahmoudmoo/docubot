import { type Prisma, type PrismaClient, type User } from '../../src/generated/prisma/client';
import { nextSequence } from './sequence';

/** Not a real argon2 hash: tests that need login hash a password themselves. */
export const FAKE_PASSWORD_HASH = '$argon2id$v=19$m=65536,t=3,p=4$not-a-real-hash';

export function buildUser(overrides: Partial<Prisma.UserCreateInput> = {}): Prisma.UserCreateInput {
  const n = nextSequence();
  return {
    email: `user-${n}@test.example`,
    name: `Test User ${n}`,
    passwordHash: FAKE_PASSWORD_HASH,
    ...overrides,
  };
}

export function createUser(
  prisma: PrismaClient,
  overrides: Partial<Prisma.UserCreateInput> = {},
): Promise<User> {
  return prisma.user.create({ data: buildUser(overrides) });
}
