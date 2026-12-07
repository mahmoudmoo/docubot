import { Controller, Get, Header, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { z } from 'zod';

import { ACCESS_TOKEN_COOKIE, type StatsOverview, StatsOverviewSchema } from '@docubot/shared';

import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { StatsOverviewQueryDto } from './dto/stats.dto';
import { StatsService } from './stats.service';

import type { AuthPrincipal } from '../auth/token.service';

/**
 * Serverless instances share no memory, so the 60 s cache is the HTTP one: the browser reuses
 * the answer for a minute. `private` keeps shared caches (CDN, proxies) away from per-tenant
 * data and `Vary: Cookie` stops one session's cached answer from serving another's.
 */
const OVERVIEW_CACHE = 'private, max-age=60';

/** Dashboard statistics of the current workspace. HTTP only; rules live in `StatsService`. */
@ApiTags('stats')
@ApiCookieAuth(ACCESS_TOKEN_COOKIE)
@Controller('stats')
export class StatsController {
  constructor(private readonly stats: StatsService) {}

  @Get('overview')
  @Header('Cache-Control', OVERVIEW_CACHE)
  @Header('Vary', 'Cookie')
  @ApiOperation({
    summary: 'Key numbers, top questions and unanswered items of the last 7/30 days',
  })
  @ApiOkResponse({
    schema: z.toJSONSchema(StatsOverviewSchema, { io: 'output' }) as Record<string, unknown>,
  })
  @ApiBadRequestResponse({ description: 'Unknown range' })
  overview(
    @CurrentUser() principal: AuthPrincipal,
    @Query() query: StatsOverviewQueryDto,
  ): Promise<StatsOverview> {
    return this.stats.overview(principal.workspaceId, query.range);
  }
}
