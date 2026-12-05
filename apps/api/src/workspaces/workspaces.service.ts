import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import {
  ErrorCode,
  type OnboardingProgressInput,
  type UpdateWorkspaceInput,
  type Workspace,
} from '@docubot/shared';

import {
  type WorkspaceChanges,
  type WorkspaceRecord,
  WorkspacesRepository,
} from './workspaces.repository';

function toWorkspace(record: WorkspaceRecord): Workspace {
  return {
    ...record,
    onboardingCompletedAt: record.onboardingCompletedAt?.toISOString() ?? null,
  };
}

/**
 * The current user's workspace and its onboarding wizard. Every method takes the workspace id
 * from the authenticated principal, never from the request, so a user can only ever touch their
 * own tenant (Standards §10).
 */
@Injectable()
export class WorkspacesService {
  constructor(private readonly workspaces: WorkspacesRepository) {}

  async get(workspaceId: string): Promise<Workspace> {
    return toWorkspace(await this.require(workspaceId));
  }

  /**
   * Applies the editable fields. Input is already validated and normalised by the shared schema
   * (unknown keys such as `ownerId` are stripped there); the explicit field copy below is a
   * second wall, so a future schema change cannot silently make another column writable.
   */
  async update(workspaceId: string, input: UpdateWorkspaceInput): Promise<Workspace> {
    const changes: WorkspaceChanges = {};
    if (input.name !== undefined) changes.name = input.name;
    if (input.website !== undefined) changes.website = input.website;
    if (input.defaultLanguage !== undefined) changes.defaultLanguage = input.defaultLanguage;
    if (input.fallbackMode !== undefined) changes.fallbackMode = input.fallbackMode;

    const updated = await this.workspaces.update(workspaceId, changes);
    if (!updated) {
      throw new NotFoundException('Workspace not found');
    }
    return toWorkspace(updated);
  }

  /**
   * Moves the wizard or finishes it.
   *
   * Steps may advance by exactly one or go back to any earlier step; asking for the step the
   * wizard is already on is a harmless no-op (a double click must not error). Completion is
   * idempotent and keeps the first completion time.
   *
   * @throws BadRequestException when the step would skip ahead.
   * @throws ConflictException when another request moved the step in between (retry).
   */
  async updateOnboarding(workspaceId: string, input: OnboardingProgressInput): Promise<Workspace> {
    const current = await this.require(workspaceId);

    if (input.completed) {
      await this.workspaces.markCompleted(workspaceId, new Date());
    } else if (input.step !== undefined && input.step !== current.onboardingStep) {
      if (input.step > current.onboardingStep + 1) {
        throw new BadRequestException({
          code: ErrorCode.BAD_REQUEST,
          message: `Cannot skip from step ${current.onboardingStep} to step ${input.step}`,
        });
      }
      const moved = await this.workspaces.moveStep(workspaceId, current.onboardingStep, input.step);
      if (!moved) {
        throw new ConflictException('Onboarding step changed, please retry');
      }
    }
    return this.get(workspaceId);
  }

  private async require(workspaceId: string): Promise<WorkspaceRecord> {
    const workspace = await this.workspaces.findById(workspaceId);
    if (!workspace) {
      throw new NotFoundException('Workspace not found');
    }
    return workspace;
  }
}
