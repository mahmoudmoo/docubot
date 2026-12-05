# CLAUDE.md

Guidance for AI coding agents (and humans) working in this repository.

## Read first

**[docs/ENGINEERING.md](docs/ENGINEERING.md)** is the source of truth: stack, repo layout, Git workflow,
PR template, testing policy (§7), CI (§8), security baseline (§10), UI rules (§11) and the global
Definition of Done (§12). If anything here disagrees with it, ENGINEERING.md wins.

## API module pattern

Every feature module in `apps/api/src/<module>/` follows:

```
<module>.controller.ts   HTTP only — no business logic
<module>.service.ts      business logic
<module>.repository.ts   the only layer that touches Prisma
<module>.module.ts
dto/                     Zod schemas from packages/shared, wrapped with createZodDto()
```

- Request validation: `class FooDto extends createZodDto(FooSchema) {}` — the global `ZodValidationPipe` validates it.
- Errors: throw Nest `HttpException`s; `AllExceptionsFilter` returns `{ error: { code, message, requestId } }`.
- Tenant scoping: `workspaceId` always comes from the authenticated user, never from the request.

## Before every commit

```sh
pnpm lint && pnpm typecheck && pnpm test
```

Commits follow Conventional Commits with a workspace scope
(`api, db, web, widget, e2e, shared, config, ci, deploy, deps, docs, repo`) — the commit-msg hook rejects anything else.
Never use `--no-verify`, never put real secrets in code or `.env.example`, never call the real AI API in tests.
