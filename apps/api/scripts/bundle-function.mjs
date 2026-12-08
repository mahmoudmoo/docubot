/**
 * Bundles the compiled API (`dist/src/main.js`, emitted by `nest build`) into one CommonJS file,
 * `dist/function/main.cjs`, which Vercel deploys as the API function (see vercel.json and
 * docs/deploy.md → "Serverless constraints").
 *
 * Why: NestJS 12 ships ESM only, while the API compiles to CommonJS. Plain Node loads it through
 * require(esm), but the Vercel function launcher wraps Module._load and require(esm) fails there
 * with ERR_REQUIRE_ESM (DOC-30). Bundling inlines every ESM-only package (and the CommonJS packages
 * that require them, e.g. @nestjs/throttler, nestjs-pino), so the function never require()s ESM.
 *
 * Bundling the tsc output, not the TypeScript sources, keeps the decorator metadata Nest's
 * dependency injection relies on (esbuild cannot emit `design:paramtypes`).
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';

const apiDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(apiDir, 'package.json'), 'utf8'));

/**
 * Direct dependencies that stay outside the bundle and are traced into the function as files:
 * CommonJS packages with native addons, WASM, worker threads or file assets that must keep their
 * own paths, and ESM packages the API loads with a native `import()` (never require()).
 * Everything else, including all of NestJS, is inlined.
 */
const EXTERNAL = [
  '@prisma/adapter-pg', // CommonJS; keeps the pg driver resolution of Prisma's adapter
  '@prisma/client', // runtime loads the query compiler (WASM) next to itself
  'argon2', // native addon (.node)
  'mammoth', // CommonJS, loaded with import() (text-extractor.ts)
  'pg', // CommonJS; optional pg-native lookup
  'pg-boss', // ESM only, loaded with import() (pg-boss-job-queue.ts)
  'pino', // CommonJS; transports run in worker threads from their own files
  'pino-http', // CommonJS, requires pino
  'unpdf', // ESM only, loaded with import() (pdf-text.ts)
];

/**
 * Optional peer packages NestJS probes for at runtime and DocuBot does not install. Leaving them
 * external keeps Nest's "package missing" handling; inlining is impossible because they are absent.
 */
const OPTIONAL_PEERS = [
  '@fastify/static',
  '@nestjs/microservices',
  '@nestjs/microservices/*',
  '@nestjs/platform-socket.io',
  '@nestjs/websockets',
  '@nestjs/websockets/*',
  'class-transformer',
  'class-transformer/*',
  'class-validator',
];

for (const name of EXTERNAL) {
  if (!(name in pkg.dependencies)) {
    throw new Error(`${name} is external but not a direct dependency of @docubot/api`);
  }
}

await build({
  entryPoints: [join(apiDir, 'dist/src/main.js')],
  outfile: join(apiDir, 'dist/function/main.cjs'),
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  external: [...EXTERNAL, ...OPTIONAL_PEERS],
  // Keep class and function names: Nest uses them as injection tokens and in log contexts.
  keepNames: true,
  sourcemap: 'linked',
  logLevel: 'warning',
  // Inlined ESM code (Nest's optional-package loader, @nestjs/swagger) calls
  // createRequire(import.meta.url), which CommonJS output would leave as `{}.url`. Point it at the
  // bundle file instead, so those lookups resolve from apps/api like the rest of the function.
  // That is also why swagger-ui-dist (assets for /docs, outside production) is a direct
  // dependency of the API pinned to @nestjs/swagger's version: it must resolve from apps/api.
  define: { 'import.meta.url': '__bundleFileUrl' },
  banner: {
    js: [
      // Vercel's nestjs preset only accepts an entrypoint whose source mentions the
      // require("@nestjs/core") import. The bundle inlines it, so this comment marks the file.
      '// Bundled DocuBot API function. NestJS is inlined: require("@nestjs/core") is never called.',
      'const __bundleFileUrl = require("node:url").pathToFileURL(__filename).href;',
    ].join('\n'),
  },
});
