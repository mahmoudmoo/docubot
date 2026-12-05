import createMiddleware from 'next-intl/middleware';

import { routing } from './i18n/routing';

export default createMiddleware(routing);

export const config = {
  // Skip the API proxy, Next internals and any path with a file extension (assets).
  matcher: ['/((?!api|trpc|_next|_vercel|.*\\..*).*)'],
};
