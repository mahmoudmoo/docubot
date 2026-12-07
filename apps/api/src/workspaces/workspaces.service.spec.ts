import { BadRequestException, ConflictException, Logger, NotFoundException } from '@nestjs/common';

import { UpdateWorkspaceSchema } from '@docubot/shared';

import { type UsersRepository } from '../users/users.repository';
import { type WorkspaceRecord, type WorkspacesRepository } from './workspaces.repository';
import { WorkspacesService } from './workspaces.service';

const record = (overrides: Partial<WorkspaceRecord> = {}): WorkspaceRecord => ({
  id: 'w1',
  name: 'Smile Care',
  website: null,
  defaultLanguage: 'AUTO',
  fallbackMode: 'ASK_EMAIL',
  onboardingStep: 1,
  onboardingCompletedAt: null,
  ...overrides,
});

function setup(initial: WorkspaceRecord | null = record()) {
  const repository = {
    findById: jest.fn().mockResolvedValue(initial),
    update: jest.fn().mockResolvedValue(initial),
    moveStep: jest.fn().mockResolvedValue(true),
    markCompleted: jest.fn().mockResolvedValue(undefined),
    deleteWithOwner: jest.fn().mockResolvedValue(true),
  };
  const users = { findById: jest.fn().mockResolvedValue({ email: 'owner@clinic.example' }) };
  return {
    repository,
    users,
    service: new WorkspacesService(
      repository as unknown as WorkspacesRepository,
      users as unknown as UsersRepository,
    ),
  };
}

describe('WorkspacesService', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
  });

  describe('get', () => {
    it('returns the workspace with an ISO completion date', async () => {
      const done = new Date('2026-12-01T10:00:00.000Z');
      const { service } = setup(record({ onboardingCompletedAt: done }));

      await expect(service.get('w1')).resolves.toMatchObject({
        id: 'w1',
        onboardingCompletedAt: '2026-12-01T10:00:00.000Z',
      });
    });

    it('throws NotFound for an unknown workspace', async () => {
      const { service } = setup(null);
      await expect(service.get('nope')).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('update', () => {
    it('passes only the editable fields, scoped to the given workspace id', async () => {
      const { service, repository } = setup();
      // Simulates what the global pipe hands over: a smuggled ownerId is already stripped.
      const input = UpdateWorkspaceSchema.parse({
        name: ' New Name ',
        website: 'https://Clinic.example/en',
        defaultLanguage: 'AR',
        fallbackMode: 'SAY_ONLY',
        ownerId: 'attacker',
      });

      await service.update('w1', input);

      expect(repository.update).toHaveBeenCalledWith('w1', {
        name: 'New Name',
        website: 'clinic.example',
        defaultLanguage: 'AR',
        fallbackMode: 'SAY_ONLY',
      });
    });

    it('ignores non-editable keys even if they reach the service', async () => {
      const { service, repository } = setup();
      const sneaky = { name: 'X1', ownerId: 'u2', onboardingStep: 4 } as never;

      await service.update('w1', sneaky);

      expect(repository.update).toHaveBeenCalledWith('w1', { name: 'X1' });
    });

    it('can clear the website', async () => {
      const { service, repository } = setup();
      await service.update('w1', { website: null });
      expect(repository.update).toHaveBeenCalledWith('w1', { website: null });
    });

    it('throws NotFound when the workspace vanished', async () => {
      const { service, repository } = setup();
      repository.update.mockResolvedValue(null);
      await expect(service.update('w1', { name: 'Abc' })).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('updateOnboarding', () => {
    it('advances by one step', async () => {
      const { service, repository } = setup(record({ onboardingStep: 1 }));
      await service.updateOnboarding('w1', { step: 2 });
      expect(repository.moveStep).toHaveBeenCalledWith('w1', 1, 2);
    });

    it('goes back to any earlier step', async () => {
      const { service, repository } = setup(record({ onboardingStep: 4 }));
      await service.updateOnboarding('w1', { step: 1 });
      expect(repository.moveStep).toHaveBeenCalledWith('w1', 4, 1);
    });

    it('rejects skipping ahead', async () => {
      const { service, repository } = setup(record({ onboardingStep: 1 }));
      await expect(service.updateOnboarding('w1', { step: 3 })).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(repository.moveStep).not.toHaveBeenCalled();
    });

    it('treats the current step as a no-op', async () => {
      const { service, repository } = setup(record({ onboardingStep: 2 }));
      await expect(service.updateOnboarding('w1', { step: 2 })).resolves.toMatchObject({
        onboardingStep: 2,
      });
      expect(repository.moveStep).not.toHaveBeenCalled();
    });

    it('reports a conflict when another request moved the step first', async () => {
      const { service, repository } = setup(record({ onboardingStep: 1 }));
      repository.moveStep.mockResolvedValue(false);
      await expect(service.updateOnboarding('w1', { step: 2 })).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('completes, and is idempotent (every call goes through the guarded write)', async () => {
      const { service, repository } = setup(record({ onboardingStep: 4 }));
      await service.updateOnboarding('w1', { completed: true });
      await service.updateOnboarding('w1', { completed: true });
      expect(repository.markCompleted).toHaveBeenCalledTimes(2);
      expect(repository.markCompleted).toHaveBeenCalledWith('w1', expect.any(Date));
      expect(repository.moveStep).not.toHaveBeenCalled();
    });

    it('throws NotFound for an unknown workspace', async () => {
      const { service } = setup(null);
      await expect(service.updateOnboarding('w1', { step: 2 })).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('delete', () => {
    const principal = { userId: 'u1', workspaceId: 'w1' };

    it('deletes the workspace and its owner when the typed name matches exactly', async () => {
      const { service, repository } = setup();
      await expect(service.delete(principal, 'Smile Care')).resolves.toBeUndefined();
      expect(repository.deleteWithOwner).toHaveBeenCalledWith('w1', 'u1');
    });

    it.each(['smile care', 'Smile Care ', ' Smile Care', 'Smile', ''])(
      'refuses %j and deletes nothing',
      async (typed) => {
        const { service, repository } = setup();
        await expect(service.delete(principal, typed)).rejects.toMatchObject({
          response: { code: 'CONFIRMATION_MISMATCH' },
        });
        expect(repository.deleteWithOwner).not.toHaveBeenCalled();
      },
    );

    it('asks for the owner email when the workspace has no name', async () => {
      const { service, repository } = setup(record({ name: null }));
      await expect(service.delete(principal, 'Smile Care')).rejects.toBeInstanceOf(
        BadRequestException,
      );
      await service.delete(principal, 'owner@clinic.example');
      expect(repository.deleteWithOwner).toHaveBeenCalledTimes(1);
    });

    it('refuses when the nameless workspace has no owner row either', async () => {
      const { service, users, repository } = setup(record({ name: null }));
      users.findById.mockResolvedValue(null);
      await expect(service.delete(principal, 'anything')).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(repository.deleteWithOwner).not.toHaveBeenCalled();
    });

    it('throws NotFound for an unknown workspace, or one deleted in between', async () => {
      await expect(setup(null).service.delete(principal, 'x')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      const { service, repository } = setup();
      repository.deleteWithOwner.mockResolvedValue(false);
      await expect(service.delete(principal, 'Smile Care')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });
});
