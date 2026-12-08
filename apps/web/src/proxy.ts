import { type NextRequest, NextResponse } from 'next/server';
import { hasLocale } from 'next-intl';
import createMiddleware from 'next-intl/middleware';

import { ACCESS_TOKEN_COOKIE, SESSION_HINT_COOKIE } from '@docubot/shared';

import { routing } from './i18n/routing';

const intlMiddleware = createMiddleware(routing);

const PROTECTED_PREFIXES = [
  '/dashboard',
  '/onboarding',
  '/knowledge-base',
  '/playground',
  '/conversations',
  '/widget',
  '/settings',
];
const GUEST_ONLY = ['/login', '/signup'];

function startsWithSegment(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`);
}

/**
 * Locale routing (next-intl) plus an auth gate. Next 16 renamed `middleware.ts` to `proxy.ts`
 * (same matcher and behaviour; it now runs on the Node.js runtime instead of Edge).
 *
 * This is a UX redirect, not the security boundary: it only checks that session cookies exist
 * (it cannot verify them without the signing secret). Every API call is still authenticated by
 * the API itself, so a forged cookie gets a page shell and 401s, never data.
 */
export default function proxy(request: NextRequest): NextResponse {
  const [, locale, ...segments] = request.nextUrl.pathname.split('/');
  if (hasLocale(routing.locales, locale)) {
    const rest = `/${segments.join('/')}`;
    const hasSession =
      request.cookies.has(ACCESS_TOKEN_COOKIE) || request.cookies.has(SESSION_HINT_COOKIE);

    if (!hasSession && PROTECTED_PREFIXES.some((prefix) => startsWithSegment(rest, prefix))) {
      return NextResponse.redirect(new URL(`/${locale}/login`, request.url));
    }
    if (hasSession && GUEST_ONLY.some((prefix) => startsWithSegment(rest, prefix))) {
      return NextResponse.redirect(new URL(`/${locale}/dashboard`, request.url));
    }
  }
  return intlMiddleware(request);
}

export const config = {
  // Skip the API proxy, Next internals and any path with a file extension (assets).
  matcher: ['/((?!api|trpc|_next|_vercel|.*\\..*).*)'],
};
