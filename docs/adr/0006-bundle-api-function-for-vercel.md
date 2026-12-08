# 0006. Bundle the API's Vercel function instead of moving the API to ESM

Status: Accepted

## Context

NestJS 12 ships as ESM only. The API compiles to CommonJS, so Node loads Nest with `require()` of an ES
module (`require(esm)`), which plain Node ≥ 22.12 supports. The first NestJS 12 preview on Vercel answered
every request with `500 FUNCTION_INVOCATION_FAILED`. Its request log showed why: Vercel's function launcher
(Node.js 26.x) patches `Module._load`, and under that patch `require()` of `@nestjs/core` throws
`ERR_REQUIRE_ESM`. The zero-config NestJS preset compiles `src/main.ts` to CommonJS itself, so the deployed
entry was a CommonJS file requiring ESM.

Two fixes were on the table: make the API an ES module, or bundle the function so it never `require()`s ESM.

## Decision

**Bundle the function.** `nest build` compiles the API as before; `scripts/bundle-function.mjs` (esbuild)
then bundles its output into one CommonJS file, `dist/function/main.cjs`, with NestJS and every package that
requires it inlined. `apps/api/vercel.json` sets `"outputDirectory": "dist/function"`, which makes the
preset use that bundle as the entrypoint. Packages that need their own files at runtime (Prisma's WASM
query compiler, `argon2`'s native addon, `pino`'s worker threads, Swagger UI assets) and the ESM-only
packages the API already loads with a native `import()` (`pg-boss`, `unpdf`) stay outside the bundle and are
traced by Vercel. CI boots the bundle with `node --no-experimental-require-module` (`smoke:function`), so a
`require(esm)` that sneaks back in fails the build, not production.

## Consequences

- NestJS 12 runs on Vercel; sources, tests, Jest and Prisma are unchanged, so the risk of the switch stays in
  one build step.
- Local development and the integration tests run the unbundled build. The bundle is covered by the CI smoke
  test, not by the full test suite.
- `EXTERNAL` in `bundle-function.mjs` must be kept right: a new ESM-only dependency has to be inlined (the
  default), and a package with runtime files has to be listed there.
- `swagger-ui-dist` becomes a direct dependency pinned to `@nestjs/swagger`'s version, because the inlined
  Swagger module resolves it from `apps/api`.
- Cold starts parse one 6 MB file instead of hundreds of small modules.

## Alternatives considered

- **Move the API to ESM** (`"type": "module"`, `NodeNext`, `.js` import suffixes, ESM Prisma client, Jest in
  ESM mode). Cleaner long term, but it does not fix the crash on its own: `@nestjs/throttler` 6 and
  `nestjs-pino` 5, the latest releases, are CommonJS and `require('@nestjs/common')`, so an ESM API would still
  `require()` ESM inside the function. It would also touch about 220 files and the whole test setup.
- **Stay on NestJS 11.** Works, but leaves the API on a major version that will stop receiving fixes, and
  Dependabot ignores for every Nest package.
- **Legacy `builds` in vercel.json** pointing `@vercel/node` at a prebuilt file. Overrides the project's build
  settings and drops the NestJS preset; more moving parts than an output directory.
