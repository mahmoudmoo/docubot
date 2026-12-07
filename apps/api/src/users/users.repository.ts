import { Injectable } from '@nestjs/common';

import { PrismaService } from '../database/prisma.service';
import { Prisma } from '../generated/prisma/client';

/** The fields auth needs about a user. `passwordHash` never leaves the auth service. */
export interface UserWithWorkspace {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  workspace: {
    id: string;
    name: string | null;
    onboardingStep: number;
    onboardingCompletedAt: Date | null;
  } | null;
}

export interface NewAccount {
  name: string;
  /** Already normalised (trimmed, lower-cased). */
  email: string;
  passwordHash: string;
  bot: { publicKey: string; name: string; welcomeMessage: string; color: string };
}

/** Thrown by `createAccount` when the email is already registered. */
export class EmailTakenError extends Error {
  constructor() {
    super('Email already registered');
    this.name = 'EmailTakenError';
  }
}

const SELECT = {
  id: true,
  email: true,
  name: true,
  passwordHash: true,
  workspace: {
    select: { id: true, name: true, onboardingStep: true, onboardingCompletedAt: true },
  },
} satisfies Prisma.UserSelect;

/** Database access for users (module pattern: the only layer that touches Prisma). */
@Injectable()
export class UsersRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByEmail(email: string): Promise<UserWithWorkspace | null> {
    return this.prisma.user.findUnique({ where: { email }, select: SELECT });
  }

  findById(id: string): Promise<UserWithWorkspace | null> {
    return this.prisma.user.findUnique({ where: { id }, select: SELECT });
  }

  /** Stores a new password hash (already hashed by `PasswordHasher`). */
  async updatePasswordHash(id: string, passwordHash: string): Promise<void> {
    await this.prisma.user.update({ where: { id }, data: { passwordHash } });
  }

  /**
   * Creates the user, their workspace (onboarding step 1) and their bot in one transaction, so a
   * failure can never leave a user without a workspace (every tenant query needs one).
   *
   * @throws EmailTakenError when the unique email constraint fires. Checking first and inserting
   * second would race two concurrent signups; the constraint is the source of truth.
   */
  async createAccount(account: NewAccount): Promise<UserWithWorkspace> {
    try {
      return await this.prisma.user.create({
        data: {
          name: account.name,
          email: account.email,
          passwordHash: account.passwordHash,
          workspace: {
            create: {
              onboardingStep: 1,
              bot: {
                create: {
                  ...account.bot,
                  suggestedQuestions: [],
                  allowedDomains: [],
                },
              },
            },
          },
        },
        select: SELECT,
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new EmailTakenError();
      }
      throw error;
    }
  }
}
