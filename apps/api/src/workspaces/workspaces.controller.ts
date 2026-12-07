import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Patch, Res } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiCookieAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { z } from 'zod';

import {
  ACCESS_TOKEN_COOKIE,
  DeleteWorkspaceSchema,
  OnboardingProgressSchema,
  UpdateWorkspaceSchema,
  type Workspace,
  WorkspaceSchema,
} from '@docubot/shared';

import { AuthCookies } from '../auth/auth-cookies';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { DeleteWorkspaceDto } from './dto/delete-workspace.dto';
import { OnboardingProgressDto } from './dto/onboarding-progress.dto';
import { UpdateWorkspaceDto } from './dto/update-workspace.dto';
import { WorkspacesService } from './workspaces.service';

import type { AuthPrincipal } from '../auth/token.service';
import type { Response } from 'express';

/** OpenAPI views of the shared Zod schemas, so Swagger documents exactly what is validated. */
const schemaOf = (schema: z.ZodType, io: 'input' | 'output' = 'input') =>
  z.toJSONSchema(schema, { io, unrepresentable: 'any' }) as Record<string, unknown>;
const WORKSPACE_DOC = { schema: schemaOf(WorkspaceSchema, 'output') };

/**
 * The current user's workspace. HTTP only: the tenant comes from the verified token
 * (`@CurrentUser()`), and every rule lives in `WorkspacesService`. Routes are authenticated by the
 * global `JwtAuthGuard` and state-changing ones pass the global `OriginGuard`.
 */
@ApiTags('workspace')
@ApiCookieAuth(ACCESS_TOKEN_COOKIE)
@Controller('workspace')
export class WorkspacesController {
  constructor(
    private readonly workspaces: WorkspacesService,
    private readonly cookies: AuthCookies,
  ) {}

  @Get()
  @ApiOperation({ summary: 'The current workspace' })
  @ApiOkResponse(WORKSPACE_DOC)
  get(@CurrentUser() principal: AuthPrincipal): Promise<Workspace> {
    return this.workspaces.get(principal.workspaceId);
  }

  @Patch()
  @ApiOperation({ summary: 'Update business details and answer behaviour' })
  @ApiBody({ schema: schemaOf(UpdateWorkspaceSchema) })
  @ApiOkResponse(WORKSPACE_DOC)
  update(
    @CurrentUser() principal: AuthPrincipal,
    @Body() body: UpdateWorkspaceDto,
  ): Promise<Workspace> {
    return this.workspaces.update(principal.workspaceId, body);
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Permanently delete the workspace, all its data and the owner account',
  })
  @ApiBody({ schema: schemaOf(DeleteWorkspaceSchema) })
  @ApiNoContentResponse()
  @ApiBadRequestResponse({ description: 'The typed name does not match the workspace name' })
  async remove(
    @CurrentUser() principal: AuthPrincipal,
    @Body() body: DeleteWorkspaceDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.workspaces.delete(principal, body.confirmName);
    // The session died with the account: do not leave dead cookies behind.
    this.cookies.clear(res);
  }

  @Patch('onboarding')
  @ApiOperation({ summary: 'Move the onboarding wizard to a step, or complete it' })
  @ApiBody({ schema: schemaOf(OnboardingProgressSchema) })
  @ApiOkResponse(WORKSPACE_DOC)
  updateOnboarding(
    @CurrentUser() principal: AuthPrincipal,
    @Body() body: OnboardingProgressDto,
  ): Promise<Workspace> {
    return this.workspaces.updateOnboarding(principal.workspaceId, body);
  }
}
