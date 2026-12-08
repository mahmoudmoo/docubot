# 0001. Monorepo and technology stack

Status: Accepted

## Context

DocuBot has four deliverables that share types and validation rules: an API, a dashboard, an embeddable
widget and end-to-end tests. It is built by one engineer who must keep every piece releasable at any time.
A request body that the web form accepts but the API rejects (or the reverse) is the most common bug in
this shape of project.

## Decision

- One repository, **pnpm workspaces + Turborepo**: `apps/{api,web,widget,e2e}` and `packages/{shared,config}`.
- **TypeScript with `strict: true` everywhere.** One language across the stack.
- **Zod schemas live in `packages/shared`.** The API validates with them (global `ZodValidationPipe`), the
  web forms reuse them (react-hook-form), the widget parses API responses with them.
- **NestJS 11** for the API (modules, DI and guards make the controller → service → repository layering
  enforceable), **Prisma** for the data layer, **Next.js 15 App Router** with next-intl for the bilingual
  dashboard, **Vite** for the widget bundle.
- Standards (workflow, testing policy, Definition of Done) are written down in
  [ENGINEERING.md](../ENGINEERING.md) and enforced in CI, not by memory.

## Consequences

- One PR can change schema, API and UI together, and CI proves they still fit. Turborepo caches unchanged
  packages, so CI stays fast.
- Contributors need Node 22 and pnpm; the shared package must be built before dependants (Turborepo handles it).
- Vercel needs two projects (web, API) pointed at sub-folders of one repo, with custom build commands.

## Alternatives considered

- **Separate repositories:** shared types would need publishing and version pinning for a one-person project.
- **Next.js API routes only:** simpler, but long-running SSE streams, a job queue and strict module
  boundaries are easier to reason about in a dedicated API.
- **Express/Fastify without Nest:** less code, but the layering rules would rely on discipline alone.
