import { Prisma } from '../generated/prisma/client';
import { WorkspacesRepository } from './workspaces.repository';

import type { PrismaService } from '../database/prisma.service';

function setup() {
  const workspace = {
    findUnique: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn().mockResolvedValue({ count: 1 }),
  };
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([{ present: true }]),
    $executeRaw: jest.fn().mockResolvedValue(2),
    user: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
  };
  const prisma = {
    workspace,
    $transaction: jest.fn((run: (client: typeof tx) => Promise<unknown>) => run(tx)),
  };
  return {
    workspace,
    tx,
    prisma,
    repository: new WorkspacesRepository(prisma as unknown as PrismaService),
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

  describe('deleteWithOwner', () => {
    it('purges pending ingestion jobs, then deletes the owner, in one transaction', async () => {
      const { repository, prisma, tx } = setup();
      const order: string[] = [];
      tx.$executeRaw.mockImplementation(() => {
        order.push('jobs');
        return Promise.resolve(2);
      });
      tx.user.deleteMany.mockImplementation(() => {
        order.push('user');
        return Promise.resolve({ count: 1 });
      });

      await expect(repository.deleteWithOwner('w1', 'u1')).resolves.toBe(true);

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(order).toEqual(['jobs', 'user']);
      // The owner must belong to the workspace being deleted: both ids scope the delete.
      expect(tx.user.deleteMany).toHaveBeenCalledWith({
        where: { id: 'u1', workspace: { is: { id: 'w1' } } },
      });
      const [strings, ...values] = tx.$executeRaw.mock.calls[0] as [string[], ...unknown[]];
      expect(strings.join('?')).toContain('DELETE FROM pgboss.job');
      expect(values).toEqual(['ingest-document', 'w1']);
    });

    it('skips the job purge when the queue schema was never created', async () => {
      const { repository, tx } = setup();
      tx.$queryRaw.mockResolvedValue([{ present: false }]);

      await expect(repository.deleteWithOwner('w1', 'u1')).resolves.toBe(true);

      expect(tx.$executeRaw).not.toHaveBeenCalled();
      expect(tx.user.deleteMany).toHaveBeenCalled();
    });

    it('returns false when no owner/workspace pair matched', async () => {
      const { repository, tx } = setup();
      tx.user.deleteMany.mockResolvedValue({ count: 0 });
      await expect(repository.deleteWithOwner('w1', 'other')).resolves.toBe(false);
    });

    it('propagates a failure so the transaction rolls back', async () => {
      const { repository, tx } = setup();
      tx.user.deleteMany.mockRejectedValue(new Error('fk violation'));
      await expect(repository.deleteWithOwner('w1', 'u1')).rejects.toThrow('fk violation');
    });
  });
});
