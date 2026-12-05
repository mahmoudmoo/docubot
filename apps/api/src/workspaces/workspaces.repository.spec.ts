import { Prisma } from '../generated/prisma/client';
import { WorkspacesRepository } from './workspaces.repository';

import type { PrismaService } from '../database/prisma.service';

function setup() {
  const workspace = {
    findUnique: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn().mockResolvedValue({ count: 1 }),
  };
  return {
    workspace,
    repository: new WorkspacesRepository({ workspace } as unknown as PrismaService),
  };
}

describe('WorkspacesRepository', () => {
  it('never selects ownerId', async () => {
    const { workspace, repository } = setup();
    await repository.findById('w1');
    const [args] = workspace.findUnique.mock.calls as [[{ select: Record<string, boolean> }]];
    expect(args[0].select).not.toHaveProperty('ownerId');
    expect(args[0]).toMatchObject({ where: { id: 'w1' } });
  });

  it('update: writes by id and returns the record', async () => {
    const { workspace, repository } = setup();
    workspace.update.mockResolvedValue({ id: 'w1' });
    await expect(repository.update('w1', { name: 'Abc' })).resolves.toEqual({ id: 'w1' });
    expect(workspace.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'w1' }, data: { name: 'Abc' } }),
    );
  });

  it('update: returns null when the row does not exist (P2025), rethrows other errors', async () => {
    const { workspace, repository } = setup();
    workspace.update.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('missing', { code: 'P2025', clientVersion: 'x' }),
    );
    await expect(repository.update('w1', {})).resolves.toBeNull();

    workspace.update.mockRejectedValueOnce(new Error('db down'));
    await expect(repository.update('w1', {})).rejects.toThrow('db down');
  });

  it('moveStep: is a compare-and-set on the current step', async () => {
    const { workspace, repository } = setup();
    await expect(repository.moveStep('w1', 1, 2)).resolves.toBe(true);
    expect(workspace.updateMany).toHaveBeenCalledWith({
      where: { id: 'w1', onboardingStep: 1 },
      data: { onboardingStep: 2 },
    });

    workspace.updateMany.mockResolvedValue({ count: 0 });
    await expect(repository.moveStep('w1', 1, 2)).resolves.toBe(false);
  });

  it('markCompleted: only stamps a workspace that is not completed yet', async () => {
    const { workspace, repository } = setup();
    const at = new Date('2026-12-01T00:00:00.000Z');
    await repository.markCompleted('w1', at);
    expect(workspace.updateMany).toHaveBeenCalledWith({
      where: { id: 'w1', onboardingCompletedAt: null },
      data: { onboardingCompletedAt: at },
    });
  });
});
