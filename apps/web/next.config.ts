import createNextIntlPlugin from 'next-intl/plugin';

import type { NextConfig } from 'next';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

/** Where the API lives. Read at build time (Vercel: set per environment, see docs/deploy.md). */
const apiUrl = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000').replace(/\/+$/, '');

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
