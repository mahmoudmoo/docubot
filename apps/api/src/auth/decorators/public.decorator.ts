import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'auth:isPublic';

/**
 * Opts a route (or controller) out of the global `JwtAuthGuard`. Routes are private by default,
 * so forgetting a decorator fails closed (401) instead of exposing tenant data.
 */
export const Public = (): MethodDecorator & ClassDecorator => SetMetadata(IS_PUBLIC_KEY, true);
