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
};

export default withNextIntl(nextConfig);
