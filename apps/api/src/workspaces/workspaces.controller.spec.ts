import { Reflector } from '@nestjs/core';

import type { Workspace } from '@docubot/shared';

import { IS_PUBLIC_KEY } from '../auth/decorators/public.decorator';
import { DeleteWorkspaceDto } from './dto/delete-workspace.dto';
import { OnboardingProgressDto } from './dto/onboarding-progress.dto';
import { UpdateWorkspaceDto } from './dto/update-workspace.dto';
import { WorkspacesController } from './workspaces.controller';

import type { AuthCookies } from '../auth/auth-cookies';
import type { WorkspacesService } from './workspaces.service';
import type { Response } from 'express';

const workspace: Workspace = {
  id: 'w1',
  name: 'Smile Care',
  website: null,
  defaultLanguage: 'AUTO',
  fallbackMode: 'ASK_EMAIL',
  onboardingStep: 1,
  onboardingCompletedAt: null,
};
const principal = { userId: 'u1', workspaceId: 'w1' };

function setup() {
  const service = {
    get: jest.fn().mockResolvedValue(workspace),
    update: jest.fn().mockResolvedValue(workspace),
    updateOnboarding: jest.fn().mockResolvedValue(workspace),
    delete: jest.fn().mockResolvedValue(undefined),
  };
  const cookies = { clear: jest.fn() };
  return {
    service,
    cookies,
    controller: new WorkspacesController(
      service as unknown as WorkspacesService,
      cookies as unknown as AuthCookies,
    ),
  };
}

describe('WorkspacesController', () => {
  it('get: scopes to the principal workspace', async () => {
    const { controller, service } = setup();
    await expect(controller.get(principal)).resolves.toBe(workspace);
    expect(service.get).toHaveBeenCalledWith('w1');
  });

  it('update: uses the principal workspace, never an id from the body', async () => {
    const { controller, service } = setup();
    const body = Object.assign(new UpdateWorkspaceDto(), { name: 'Abc' });
    await controller.update(principal, body);
    expect(service.update).toHaveBeenCalledWith('w1', body);
  });

  it('updateOnboarding: uses the principal workspace', async () => {
    const { controller, service } = setup();
    const body = Object.assign(new OnboardingProgressDto(), { step: 2 });
    await controller.updateOnboarding(principal, body);
    expect(service.updateOnboarding).toHaveBeenCalledWith('w1', body);
  });

  it('remove: deletes the principal workspace, then clears the session cookies', async () => {
    const { controller, service, cookies } = setup();
    const fakeRes: unknown = {};
    const res = fakeRes as Response;
    const body = Object.assign(new DeleteWorkspaceDto(), { confirmName: 'Smile Care' });

    await controller.remove(principal, body, res);

    expect(service.delete).toHaveBeenCalledWith(principal, 'Smile Care');
    expect(cookies.clear).toHaveBeenCalledWith(res);
  });

  it('remove: keeps the cookies when the deletion is refused', async () => {
    const { controller, service, cookies } = setup();
    service.delete.mockRejectedValue(new Error('mismatch'));
    const fakeRes: unknown = {};
    const body = Object.assign(new DeleteWorkspaceDto(), { confirmName: 'nope' });

    await expect(controller.remove(principal, body, fakeRes as Response)).rejects.toThrow(
      'mismatch',
    );
    expect(cookies.clear).not.toHaveBeenCalled();
  });

  it('is not public: the global JwtAuthGuard protects every route', () => {
    const reflector = new Reflector();
    for (const name of ['get', 'update', 'updateOnboarding', 'remove']) {
      const route = Reflect.get(WorkspacesController.prototype, name) as () => void;
      expect(reflector.get<boolean | undefined>(IS_PUBLIC_KEY, route)).toBeUndefined();
    }
  });
});
