import { applyDecorators, SetMetadata } from '@nestjs/common';

import { Public } from '../auth/decorators/public.decorator';

export const IS_WIDGET_ROUTE_KEY = 'widget:isWidgetRoute';

/**
 * Marks a controller as part of the public widget API, which runs cross-origin on customer
 * sites without cookies:
 * - `@Public()`: no session — the bot's public key identifies the tenant.
 * - opts out of the dashboard's CSRF `OriginGuard`, whose allow-list holds only dashboard
 *   origins. CSRF needs ambient credentials to abuse; these routes never read cookies and
 *   answer CORS without `Allow-Credentials`, so the per-bot `BotOriginGuard` takes its place.
 */
export const WidgetRoute = (): ClassDecorator & MethodDecorator =>
  applyDecorators(Public(), SetMetadata(IS_WIDGET_ROUTE_KEY, true));
