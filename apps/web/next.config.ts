import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Linting runs as its own Turborepo task (`pnpm lint`) with the shared flat
  // config, so `next build` does not run a second, differently-configured pass.
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
