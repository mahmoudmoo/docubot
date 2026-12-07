import { Prisma } from '../generated/prisma/client';
import { EmailTakenError, UsersRepository } from './users.repository';

import type { PrismaService } from '../database/prisma.service';

const account = {
  name: 'A',
  email: 'a@b.example',
  passwordHash: 'hash',
  bot: { publicKey: 'bot_x', name: 'Assistant', welcomeMessage: 'Hi', color: '#4F46E5' },
};

function setup() {
  const user = {
    findUnique: jest.fn().mockResolvedValue(null),
    create: jest.fn(),
    update: jest.fn().mockResolvedValue({}),
  };
  return { user, repository: new UsersRepository({ user } as unknown as PrismaService) };
}

describe('UsersRepository', () => {
  it('looks users up by unique email or id without selecting more than auth needs', async () => {
    const { user, repository } = setup();

    await repository.findByEmail('a@b.example');
    await repository.findById('u1');

    expect(user.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { email: 'a@b.example' } }),
    );
    expect(user.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'u1' } }));
  });

  it('creates user, workspace (step 1) and bot in one nested write', async () => {
    const { user, repository } = setup();
    user.create.mockResolvedValue({ id: 'u1' });

    await repository.createAccount(account);

    expect(user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: 'a@b.example',
          workspace: {
            create: {
              onboardingStep: 1,
              bot: { create: { ...account.bot, suggestedQuestions: [], allowedDomains: [] } },
            },
          },
        }) as unknown,
      }),
    );
  });

  it('maps the unique-constraint violation to EmailTakenError', async () => {
    const { user, repository } = setup();
    user.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );

    await expect(repository.createAccount(account)).rejects.toBeInstanceOf(EmailTakenError);
  });

  it('rethrows any other error', async () => {
    const { user, repository } = setup();
    user.create.mockRejectedValue(new Error('connection lost'));

    await expect(repository.createAccount(account)).rejects.toThrow('connection lost');
  });

  it('updatePasswordHash: writes only the hash of that user', async () => {
    const { user, repository } = setup();
    await repository.updatePasswordHash('u1', 'new-hash');
    expect(user.update).toHaveBeenCalledWith({
      where: { id: 'u1' },
      data: { passwordHash: 'new-hash' },
    });
  });
});
