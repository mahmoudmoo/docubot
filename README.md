# DocuBot

AI customer-support chatbot (RAG) that answers from your documents in Arabic & English.

A business uploads its FAQs, price lists and policies; DocuBot turns them into an embeddable chat widget that
answers visitors **only from those documents**, cites its sources, and hands unanswered questions back to the
owner as leads. The dashboard is bilingual (Arabic RTL / English LTR).

**Try it (no sign-up):** [Smile Care dental clinic demo](https://docubot-web.vercel.app/en/demo) ·
[بالعربي](https://docubot-web.vercel.app/ar/demo) — a fictional clinic's website with the real chat widget.

**Live app:** [docubot-web.vercel.app](https://docubot-web.vercel.app) · API health:
[docubot-api.vercel.app/health](https://docubot-api.vercel.app/health) — deployed automatically after green CI
on `main` ([docs/deploy.md](docs/deploy.md)).

**Stack:** pnpm + Turborepo · NestJS 11 · Next.js 15 · Tailwind v4 + shadcn/ui · PostgreSQL + pgvector ·
Zod · Jest / Vitest / Playwright. Full details in [docs/ENGINEERING.md](docs/ENGINEERING.md).

## Prerequisites

| Tool    | Version                                                           |
| ------- | ----------------------------------------------------------------- |
| Node.js | 22 LTS (`.nvmrc`)                                                 |
| pnpm    | 9 (`corepack enable` picks the pinned version)                    |
| Docker  | Runs the local Postgres + pgvector database and integration tests |

## Quick start

```sh
pnpm install
pnpm db:up && pnpm db:migrate && pnpm db:seed   # Postgres 16 + pgvector with the Smile Care demo
pnpm dev
```

- API → http://localhost:4000 (`curl localhost:4000/health`)
- Web → http://localhost:3000

No `.env` is needed to start: in development the API falls back to the documented defaults in
[`.env.example`](.env.example). To override anything, copy it to `.env` and edit. Production never falls back —
every variable must be set explicitly.

The seed creates the demo owner `owner@smilecare.example` with the password from `SEED_OWNER_PASSWORD`.
Re-running `pnpm db:seed` is a no-op; `pnpm db:reset` wipes the database and seeds it again.

For E2E tests, install the Playwright browser once: `pnpm --filter @docubot/e2e install:browsers`.
E2E runs reset and seed their own `docubot_e2e` database, never your dev data — see [docs/testing.md](docs/testing.md).

## Scripts

| Command                  | What it does                                                    |
| ------------------------ | --------------------------------------------------------------- |
| `pnpm dev`               | Runs the API and web app in watch mode                          |
| `pnpm build`             | Production build of every workspace (Turborepo-cached)          |
| `pnpm lint`              | ESLint (zero warnings allowed) + Prettier check                 |
| `pnpm typecheck`         | `tsc --noEmit` in every workspace                               |
| `pnpm test`              | Unit tests with coverage gates (Jest for API, Vitest elsewhere) |
| `pnpm test:integration`  | API integration tests (Supertest + Testcontainers Postgres)     |
| `pnpm test:e2e`          | Builds api + web and runs Playwright (`en`, `ar`, `mobile`)     |
| `pnpm format`            | Formats everything with Prettier                                |
| `pnpm db:up` / `db:down` | Starts / stops the local databases (docker-compose.yml)         |
| `pnpm db:migrate`        | Applies the committed migrations (`prisma migrate deploy`)      |
| `pnpm db:migrate:dev`    | Creates a new migration from schema changes                     |
| `pnpm db:seed`           | Seeds the Smile Care demo (idempotent)                          |
| `pnpm seed:demo`         | Creates/updates the public live demo bot (production-safe)      |
| `pnpm db:reset`          | Drops everything, re-applies migrations and seeds               |
| `pnpm db:studio`         | Opens Prisma Studio                                             |

## Repository layout

```
apps/
  api/      NestJS REST API
  web/      Next.js dashboard, landing page and demo site
  widget/   Embeddable chat widget (single IIFE file, Shadow DOM)
  e2e/      Playwright end-to-end tests
packages/
  shared/   Zod schemas and types shared by API, web and widget
  config/   Shared tsconfig, ESLint and Prettier presets
docs/
  ENGINEERING.md   Engineering standards — read before contributing
  ARCHITECTURE.md  Data model (ER diagram) and database conventions
  ci.md            CI jobs, branch protection, and how to reproduce each check locally
  deploy.md        Vercel + Neon deployment, env vars, rollback and secret rotation
  design/          Approved UI prototype screenshots
```

## Contributing

One Linear issue = one branch = one PR. Commits follow Conventional Commits (enforced by a commit-msg hook),
and every PR uses the [template](.github/pull_request_template.md). See
[docs/ENGINEERING.md](docs/ENGINEERING.md) for the full workflow, testing policy and Definition of Done,
and [docs/ci.md](docs/ci.md) for the CI gates every PR must pass.
