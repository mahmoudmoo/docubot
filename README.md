# DocuBot

AI customer-support chatbot (RAG) that answers from your documents in Arabic & English.

A business uploads its FAQs, price lists and policies; DocuBot turns them into an embeddable chat widget that
answers visitors **only from those documents**, cites its sources, and hands unanswered questions back to the
owner as leads. The dashboard is bilingual (Arabic RTL / English LTR).

**Stack:** pnpm + Turborepo · NestJS 11 · Next.js 15 · Tailwind v4 + shadcn/ui · PostgreSQL + pgvector ·
Zod · Jest / Vitest / Playwright. Full details in [docs/ENGINEERING.md](docs/ENGINEERING.md).

## Prerequisites

| Tool    | Version                                                      |
| ------- | ------------------------------------------------------------ |
| Node.js | 22 LTS (`.nvmrc`)                                            |
| pnpm    | 9 (`corepack enable` picks the pinned version)               |
| Docker  | Needed from the database issue (DOC-3) onward, not for DOC-1 |

## Quick start

```sh
pnpm install
pnpm dev
```

- API → http://localhost:4000 (`curl localhost:4000/health`)
- Web → http://localhost:3000

No `.env` is needed to start: in development the API falls back to the documented defaults in
[`.env.example`](.env.example). To override anything, copy it to `.env` and edit. Production never falls back —
every variable must be set explicitly.

For E2E tests, install the Playwright browser once: `pnpm --filter @docubot/e2e install:browsers`.

## Scripts

| Command                 | What it does                                                    |
| ----------------------- | --------------------------------------------------------------- |
| `pnpm dev`              | Runs the API and web app in watch mode                          |
| `pnpm build`            | Production build of every workspace (Turborepo-cached)          |
| `pnpm lint`             | ESLint (zero warnings allowed) + Prettier check                 |
| `pnpm typecheck`        | `tsc --noEmit` in every workspace                               |
| `pnpm test`             | Unit tests with coverage gates (Jest for API, Vitest elsewhere) |
| `pnpm test:integration` | API integration tests (Supertest against the real Nest app)     |
| `pnpm test:e2e`         | Builds the web app and runs Playwright (`en` + `ar` projects)   |
| `pnpm format`           | Formats everything with Prettier                                |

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
  ci.md            CI jobs, branch protection, and how to reproduce each check locally
  design/          Approved UI prototype screenshots
```

## Contributing

One Linear issue = one branch = one PR. Commits follow Conventional Commits (enforced by a commit-msg hook),
and every PR uses the [template](.github/pull_request_template.md). See
[docs/ENGINEERING.md](docs/ENGINEERING.md) for the full workflow, testing policy and Definition of Done,
and [docs/ci.md](docs/ci.md) for the CI gates every PR must pass.
