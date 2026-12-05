import { Reflector } from '@nestjs/core';

import type { Workspace } from '@docubot/shared';

import { IS_PUBLIC_KEY } from '../auth/decorators/public.decorator';
import { OnboardingProgressDto } from './dto/onboarding-progress.dto';
import { UpdateWorkspaceDto } from './dto/update-workspace.dto';
import { WorkspacesController } from './workspaces.controller';

import type { WorkspacesService } from './workspaces.service';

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
  };
  return { service, controller: new WorkspacesController(service as unknown as WorkspacesService) };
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

  it('is not public: the global JwtAuthGuard protects every route', () => {
    const reflector = new Reflector();
    for (const name of ['get', 'update', 'updateOnboarding']) {
      const route = Reflect.get(WorkspacesController.prototype, name) as () => void;
      expect(reflector.get<boolean | undefined>(IS_PUBLIC_KEY, route)).toBeUndefined();
    }
  });
});
