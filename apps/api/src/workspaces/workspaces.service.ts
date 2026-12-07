import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import {
  ErrorCode,
  type OnboardingProgressInput,
  type UpdateWorkspaceInput,
  type Workspace,
} from '@docubot/shared';

import { UsersRepository } from '../users/users.repository';
import {
  type WorkspaceChanges,
  type WorkspaceRecord,
  WorkspacesRepository,
} from './workspaces.repository';

import type { AuthPrincipal } from '../auth/token.service';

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
  private readonly logger = new Logger(WorkspacesService.name);

  constructor(
    private readonly workspaces: WorkspacesRepository,
    private readonly users: UsersRepository,
  ) {}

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
   * Irreversibly deletes the workspace and everything in it, together with its owner account.
   *
   * Threat: an accidental click, or a hijacked session, wiping a business. The caller must type
   * the workspace name exactly (compared as-is: no trimming, no case folding). A workspace that
   * never got a name is confirmed with the owner's email instead, which the UI shows.
   *
   * @throws BadRequestException `CONFIRMATION_MISMATCH` when the text does not match.
   * @throws NotFoundException when the workspace is already gone.
   */
  async delete(principal: AuthPrincipal, confirmName: string): Promise<void> {
    const workspace = await this.require(principal.workspaceId);
    const expected = workspace.name ?? (await this.users.findById(principal.userId))?.email;
    if (expected === undefined || confirmName !== expected) {
      throw new BadRequestException({
        code: ErrorCode.CONFIRMATION_MISMATCH,
        message: 'The confirmation does not match the workspace name',
      });
    }
    if (!(await this.workspaces.deleteWithOwner(principal.workspaceId, principal.userId))) {
      throw new NotFoundException('Workspace not found');
    }
    // Ids only: no name or email in logs (Standards §10).
    this.logger.log(
      { workspaceId: principal.workspaceId, userId: principal.userId },
      'Workspace deleted',
    );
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
