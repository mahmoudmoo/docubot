import createNextIntlPlugin from 'next-intl/plugin';

import type { NextConfig } from 'next';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

/** Where the API lives. Read at build time (Vercel: set per environment, see docs/deploy.md). */
const apiUrl = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000').replace(/\/+$/, '');

/**
 * Baseline hardening for every page (OWASP ZAP baseline findings, DOC-25). No CSP yet: Next.js
 * inlines bootstrap scripts, so a safe policy needs per-request nonces (follow-up in docs/SECURITY.md).
 * - nosniff: the browser must not guess a type for a response (script-from-upload attacks).
 * - frame-ancestors via X-Frame-Options: the dashboard is never meant to be framed (clickjacking).
 *   The widget is a script, not a frame, so customer sites are unaffected.
 * - Referrer-Policy: do not leak dashboard paths to third parties.
 * - Permissions-Policy: the app uses no camera, microphone or geolocation.
 */
const SECURITY_HEADERS = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Linting runs as its own Turborepo task (`pnpm lint`) with the shared flat
  // config, so `next build` does not run a second, differently-configured pass.
  eslint: { ignoreDuringBuilds: true },
  /**
   * Same-origin API proxy: the browser calls `/api/*` on the web origin and Next forwards it to
   * the API. Web and API are different sites in production (`*.vercel.app` is a public suffix),
   * so without the proxy `SameSite=Lax` session cookies would never be sent and this app's
   * middleware could not see them. Through the proxy they are first-party cookies.
   */
  rewrites() {
    return Promise.resolve([{ source: '/api/:path*', destination: `${apiUrl}/:path*` }]);
  },
  /**
   * The embeddable widget (`public/widget.js`, copied from apps/widget by scripts/copy-widget.mjs).
   * `widget.js?v=<content hash>` is immutable for a year; the bare URL revalidates every 5 minutes
   * so snippets without a hash still pick up new releases. The widget's fonts are fetched
   * cross-origin from customer sites, which browsers only allow for fonts with CORS headers.
   */
  headers() {
    const immutable = 'public, max-age=31536000, immutable';
    return Promise.resolve([
      {
        source: '/:path*',
        headers: SECURITY_HEADERS,
      },
      {
        source: '/widget.js',
        has: [{ type: 'query' as const, key: 'v' }],
        headers: [{ key: 'Cache-Control', value: immutable }],
      },
      {
        source: '/widget.js',
        missing: [{ type: 'query' as const, key: 'v' }],
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=300, stale-while-revalidate=86400' },
        ],
      },
      {
        source: '/widget-fonts/:file*',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=86400' },
          { key: 'Access-Control-Allow-Origin', value: '*' },
        ],
      },
    ]);
  },
};

export default withNextIntl(nextConfig);
