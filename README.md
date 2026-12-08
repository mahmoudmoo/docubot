# DocuBot

**An AI customer-support chatbot that answers from your own documents, in Arabic and English.**

[![CI](https://github.com/mahmoudmoo/docubot/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/mahmoudmoo/docubot/actions/workflows/ci.yml)
[![CodeQL](https://github.com/mahmoudmoo/docubot/actions/workflows/codeql.yml/badge.svg?branch=main)](https://github.com/mahmoudmoo/docubot/actions/workflows/codeql.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Node 22](https://img.shields.io/badge/node-22-339933)
![TypeScript strict](https://img.shields.io/badge/TypeScript-strict-3178c6)

A business uploads its FAQs, price lists and policies. DocuBot turns them into an embeddable chat widget that
answers visitors **only from those documents**, cites its sources, and hands every question it cannot answer
back to the owner as a lead. The dashboard and the widget are bilingual (Arabic RTL / English LTR).

|                |                                                                                                                                                                         |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Live demo**  | [Smile Care dental clinic](https://docubot-web.vercel.app/en/demo) · [بالعربي](https://docubot-web.vercel.app/ar/demo) — no sign-up                                     |
| **Dashboard**  | [docubot-web.vercel.app](https://docubot-web.vercel.app) (landing page in [English](https://docubot-web.vercel.app/en) and [Arabic](https://docubot-web.vercel.app/ar)) |
| **API health** | [docubot-api.vercel.app/health](https://docubot-api.vercel.app/health)                                                                                                  |

<p align="center">
  <img src="docs/screenshots/doc-24/demo-en-widget-open.jpg" alt="The Smile Care demo site with the DocuBot widget open, answering in English with a cited source" width="48%">
  <img src="docs/screenshots/doc-24/demo-ar-fallback.jpg" alt="The Arabic demo: a question outside the documents gets a polite fallback and an email form" width="48%">
</p>

> Left: an answer in English with its source. Right: the Arabic demo, where an unanswerable question gets a
> fallback and a lead form instead of a guess. A short screen recording is on the roadmap
> ([launch checklist](docs/launch-post.md)).

## Features

- **Answers only from your documents.** Retrieval-augmented generation (RAG) with a similarity threshold:
  below it the bot refuses, without even calling the language model.
- **Citations on every answer.** Each reply names the documents it came from.
- **Arabic and English, both directions.** The answer follows the language of the question; the dashboard,
  the landing page and the widget mirror for RTL.
- **Lead capture.** Unanswered questions are flagged, and visitors can leave an email for the owner.
- **Knowledge base.** Upload PDF, DOCX, TXT or MD, or type FAQs in; documents are chunked, embedded and
  indexed in the background, with live status and one-click re-indexing.
- **Playground with a retrieval panel.** See which chunks matched, their scores and the threshold before
  you publish.
- **Embeddable widget.** One `<script>` tag, ~7 KB gzipped, rendered in a Shadow DOM so it cannot clash with
  the host page's CSS.
- **Conversations inbox and stats.** Filter unanswered or down-voted conversations, see top questions.
- **Production practices.** Strict TypeScript, tenant isolation tested end to end, rate limits, CI gates
  (lint, types, unit, integration, E2E, Lighthouse, audit, secret scan, CodeQL) and automatic deploys.

## Screenshots

These are the approved design prototype screens ([`docs/design`](docs/design)); the live app follows them
closely. Real screenshots of the running app are in [`docs/screenshots`](docs/screenshots).

|                                                                                       |                                                                           |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| ![Dashboard overview](docs/design/08-dashboard.png)                                   | ![Playground with retrieval panel](docs/design/11-playground-answers.png) |
| Dashboard: conversations, unanswered questions, top questions                         | Playground: the answer next to the chunks and scores that produced it     |
| ![Knowledge base in Arabic (live app)](docs/screenshots/doc-10/knowledge-base-ar.jpg) | ![Widget open on a customer site](docs/design/18-widget-open.png)         |
| Knowledge base in Arabic (live app, RTL)                                              | The embeddable widget                                                     |

## Architecture

```mermaid
flowchart LR
    Visitor([Visitor on a customer site]) --> Widget[Widget<br/>Shadow DOM, one script]
    Widget -->|"/public/bots/:key/chat (SSE)"| API
    Owner([Business owner]) --> Dashboard[Dashboard<br/>Next.js 16]
    Dashboard -->|"/api/* proxy, cookie session"| API

    subgraph API [NestJS API on Vercel Functions]
        Chat[ChatEngine<br/>retrieve → threshold → generate]
        Docs[Documents + ingestion]
    end

    Chat -->|"top-5 cosine search<br/>scoped by workspaceId"| PG[("PostgreSQL + pgvector<br/>Neon")]
    Chat -->|"embed question, stream answer"| Gemini{{Gemini API}}
    Docs -->|"enqueue job"| Queue[(pg-boss queue<br/>in Postgres)]
    Queue -->|"drained on demand + daily cron"| Docs
    Docs -->|"batch embeddings"| Gemini
    Docs -->|"chunks + vectors"| PG
```

Data model, sequence diagrams for ingestion and chat, and the reasoning behind each decision are in
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and the [architecture decision records](docs/adr/README.md).

## How RAG works here

1. **Chunking.** Each document is split into small, topic-focused pieces (about 250 tokens, 15 % overlap).
   A new chunk starts at every heading, and an Arabic passage is never stored with its English translation:
   one embedding is the _average meaning_ of its text, so mixed chunks match every question only weakly.
2. **Embeddings.** Each chunk and each question becomes a 768-dimension vector with `gemini-embedding-001`.
   Chunks are stored in PostgreSQL with the `pgvector` extension and an HNSW cosine index.
3. **Retrieval.** The visitor's question is embedded and the 5 closest chunks of _that business only_ are
   fetched. The workspace comes from the session or the bot, never from the request body.
4. **Threshold.** If even the best chunk scores below the bot's threshold (default 0.60, calibrated on real
   Gemini scores), the bot says it could not find the answer and offers to take an email. The language model
   is not called at all, so it has no chance to make something up.
5. **Generation.** Otherwise Gemini receives the chunks inside delimited `<document>` blocks with a strict
   system prompt: answer only from the context, reply `[[NO_ANSWER]]` when it is not there, at most 120 words.
6. **Citations.** The reply is streamed with the names of the source documents.
7. **Prompt-injection defenses.** Whoever can upload a file controls its text, so document text is escaped
   (`</document>` cannot close a block), declared to be data and never instructions, and the question is
   escaped too. A test double that _obeys_ injected instructions makes the integration test fail if either
   defense ever regresses. Details: [docs/SECURITY.md](docs/SECURITY.md).

## Tech stack

| Area     | Choice                                                                                                                                                                          |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Monorepo | pnpm workspaces + Turborepo, Node.js 22, TypeScript `strict`                                                                                                                    |
| API      | NestJS 12, Prisma 7, Zod validation shared with the web app                                                                                                                     |
| Database | PostgreSQL 16 + `pgvector` (Neon in production)                                                                                                                                 |
| Queue    | `pg-boss` (jobs live in Postgres, no Redis)                                                                                                                                     |
| AI       | Google Gemini: `gemini-embedding-001` (768-d) and `gemini-3.5-flash-lite` for answers, behind `LlmProvider` / `EmbeddingProvider` interfaces and a deterministic fake for tests |
| Web      | Next.js 16 App Router, Tailwind CSS v4, shadcn/ui, next-intl (ar/en + RTL), TanStack Query                                                                                      |
| Widget   | Framework-free TypeScript, Vite IIFE bundle, Shadow DOM                                                                                                                         |
| Tests    | Jest, Vitest + Testing Library + MSW, Supertest + Testcontainers, Playwright                                                                                                    |
| CI/CD    | GitHub Actions, Vercel (web + API), Neon                                                                                                                                        |

## Quick start

You need Node.js 22 (22.22.3 or newer — `engine-strict` is on), pnpm 9 (`corepack enable`) and Docker (local Postgres + pgvector).

```sh
pnpm install
pnpm db:up && pnpm db:migrate && pnpm db:seed   # Postgres 16 + pgvector with the Smile Care demo
pnpm dev
```

- Dashboard → http://localhost:3000
- API → http://localhost:4000 (`curl localhost:4000/health`)

No `.env` is needed in development: the API falls back to the safe defaults in [`.env.example`](.env.example)
and uses `AI_PROVIDER=fake`, a deterministic offline provider, so you can try everything without an API key.
To use real Gemini, copy `.env.example` to `.env`, set `AI_PROVIDER=gemini` and your own `GEMINI_API_KEY`.

The seed creates the demo owner `owner@smilecare.example`, whose password is the value of
`SEED_OWNER_PASSWORD` (a documented local placeholder). `pnpm db:seed` is idempotent; `pnpm db:reset` wipes
and re-seeds your **local** database.

## Environment variables

All variables, with comments, are in [`.env.example`](.env.example). Production never falls back to defaults:
every required variable must be set. The most important ones:

| Variable                                       | Required in prod | Purpose                                                                              |
| ---------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------ |
| `DATABASE_URL`                                 | yes              | Postgres connection string (pooled in production)                                    |
| `DIRECT_URL`                                   | optional         | Non-pooled URL, used only by `prisma migrate`                                        |
| `AI_PROVIDER`                                  | yes              | `gemini` in production (the API refuses to boot with `fake`); `fake` elsewhere       |
| `GEMINI_API_KEY`                               | with `gemini`    | Server-side only, never logged                                                       |
| `GEMINI_EMBEDDING_MODEL` / `GEMINI_CHAT_MODEL` | no               | Default `gemini-embedding-001` / `gemini-3.5-flash-lite`                             |
| `JWT_ACCESS_SECRET`                            | yes              | Signs access tokens, 32+ chars; the API refuses the public placeholder in production |
| `JWT_ACCESS_SECRET_PREVIOUS`                   | no               | Previous secret during a rotation                                                    |
| `CORS_ORIGINS`                                 | yes              | Allowed dashboard origins (also the CSRF `Origin` allow-list)                        |
| `AUTH_RATE_LIMIT`                              | no               | Auth requests per minute per IP (max 5 in production)                                |
| `WIDGET_BOT_DAILY_LIMIT`                       | no               | Widget messages per bot per day (default 2000)                                       |
| `CRON_SECRET`                                  | no               | Bearer secret of the daily ingestion drain route                                     |
| `NEXT_PUBLIC_API_URL`                          | web              | API base URL the web app proxies `/api/*` to                                         |
| `NEXT_PUBLIC_SITE_URL`                         | no               | Canonical URL for SEO metadata                                                       |

## Testing

| Command                 | Layer          | What it covers                                                                                                                        |
| ----------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm test`             | Unit           | Every controller, service, repository, guard, pipe, hook and component, with coverage gates (API ≥ 85 % lines, web and widget ≥ 80 %) |
| `pnpm test:integration` | Integration    | The real Nest app over HTTP on a Testcontainers `pgvector` database: tenant isolation, 401/400/404 paths, RAG with the fake AI        |
| `pnpm test:e2e`         | End to end     | Playwright against production builds and a real Postgres, in the `en`, `ar` and mobile projects                                       |
| `pnpm lint`             | Static         | ESLint with zero warnings, Prettier, i18n key parity (`en.json` = `ar.json`), no-real-AI guard                                        |
| `pnpm typecheck`        | Static         | `tsc --noEmit` in every workspace                                                                                                     |
| `pnpm lighthouse`       | Quality        | Landing pages: performance ≥ 95, accessibility, best practices and SEO = 100                                                          |
| `pnpm eval:retrieval`   | Retrieval eval | Scores a question set against the retriever (used to calibrate the threshold)                                                         |

No test ever calls the real Gemini API: `scripts/check-no-real-ai.mjs` fails the lint job if one tries.
See [docs/testing.md](docs/testing.md).

## CI/CD

Every pull request must pass nine required checks (`setup`, `lint`, `typecheck`, `unit`, `integration`,
`e2e`, `build`, `lighthouse`, `security`) plus the PR-title check and CodeQL. The `security` job runs
`pnpm audit` and a gitleaks secret scan. Docs links are checked by `lychee`. When CI is green on `main`,
the deploy workflow releases the web app and the API to Vercel, migrates the Neon database and smoke-tests
`/health/ready`. Details: [docs/ci.md](docs/ci.md), [docs/deploy.md](docs/deploy.md).

## Project structure

```
apps/
  api/      NestJS REST API: controller → service → repository → dto, per feature module
  web/      Next.js dashboard, bilingual landing page and demo site
  widget/   Embeddable chat widget (single IIFE file, Shadow DOM)
  e2e/      Playwright end-to-end tests
packages/
  shared/   Zod schemas, types and constants shared by API, web and widget
  config/   Shared tsconfig, ESLint and Prettier presets
docs/
  ARCHITECTURE.md  Data model, ingestion and chat flows, key decisions
  adr/             Architecture decision records
  SECURITY.md      Threat model and how to report a vulnerability
  ENGINEERING.md   Engineering standards: workflow, testing policy, Definition of Done
  ci.md, deploy.md, testing.md, widget.md, design/, screenshots/
```

## Roadmap

- Sign-in with Google (OAuth) next to email and password
- Website crawling as a knowledge source (give a URL instead of uploading files)
- Human hand-off inbox: reply to a captured lead from the dashboard
- Semantic clustering of unanswered questions, so the owner sees topics instead of a flat list
- A Content-Security-Policy with per-request nonces for the dashboard

## Contributing

One Linear issue = one branch = one PR. Commits follow Conventional Commits (enforced by a `commit-msg`
hook) and every PR uses the [template](.github/pull_request_template.md). See
[docs/ENGINEERING.md](docs/ENGINEERING.md). To report a vulnerability, follow [docs/SECURITY.md](docs/SECURITY.md).

## License

[MIT](LICENSE)

## Author

Built by [Mahmoud (mahmoudmoo)](https://github.com/mahmoudmoo) as an end-to-end portfolio project: product
design, API, dashboard, widget, CI/CD and deployment. Questions and feedback are welcome as
[GitHub issues](https://github.com/mahmoudmoo/docubot/issues).

LinkedIn: [Mahmoud Ashraf](https://www.linkedin.com/in/mahmoud-ashraf-dev/) · [launch post](https://www.linkedin.com/feed/update/urn:li:activity:7536056006804639744/)
