# DocuBot — Engineering Standards

These rules apply to **every** Linear issue and every pull request. An issue is not done until everything here that applies to it is true. If an issue's own "Definition of Done" is stricter, the issue wins.

---

## 1. Product in one paragraph

DocuBot is a multi-tenant SaaS that turns a business's documents (FAQs, price lists, policies, guides) into an AI customer-support chatbot. The owner uploads files, the system extracts text, splits it into chunks, embeds them into PostgreSQL + pgvector, and an embeddable widget on the owner's website answers visitors in **Arabic or English** using **retrieval-augmented generation (RAG)** — only from the owner's documents, always citing the source, and handing unanswered questions back to the owner (lead capture). The dashboard UI is bilingual (Arabic RTL / English LTR).

- **Approved prototype (source of truth for UI):** https://claude.ai/artifact/L9tWammCtQb5aTogoftAwh
- **Screenshots of every screen:** embedded in each Linear issue, and in the repo under `docs/design/`.

---

## 2. Tech stack (fixed — do not swap without an ADR)

| Area              | Choice                                                                                                                              |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Monorepo          | pnpm workspaces + Turborepo, Node.js 22 LTS, TypeScript `strict: true` everywhere                                                   |
| API               | NestJS 12 (`apps/api`), Prisma ORM, PostgreSQL 16 + `pgvector`                                                                      |
| Validation        | Zod schemas in `packages/shared`, used by API (via a Zod validation pipe) and Web (react-hook-form)                                 |
| Background jobs   | `pg-boss` (Postgres-backed queue — no Redis needed)                                                                                 |
| AI                | Google Gemini (chat + embeddings) behind `LlmProvider` / `EmbeddingProvider` interfaces; a deterministic `FakeAiProvider` for tests |
| Web               | Next.js 16 App Router (`apps/web`), Tailwind CSS v4, shadcn/ui, next-intl (ar/en + RTL), TanStack Query                             |
| Widget            | `apps/widget` — framework-free TypeScript, built by Vite into one IIFE file, rendered inside **Shadow DOM**                         |
| Unit tests        | Jest (API), Vitest + React Testing Library + MSW (Web, Widget)                                                                      |
| Integration tests | Jest + Supertest + Testcontainers (`pgvector/pgvector:pg16`)                                                                        |
| E2E tests         | Playwright (`apps/e2e`), runs the real API + Web against a real Postgres, AI = `FakeAiProvider`                                     |
| CI/CD             | GitHub Actions; Web + API → Vercel; DB → Neon                                                                                       |

## 3. Repository layout

```
apps/
  api/        NestJS API          (src/<module>/{*.controller,*.service,*.repository,*.module,dto}.ts)
  web/        Next.js dashboard + landing + demo site
  widget/     Embeddable chat widget (IIFE bundle)
  e2e/        Playwright tests (owner + visitor journeys)
packages/
  shared/     Zod schemas, shared types, constants (no runtime deps on Nest/React)
  config/     Shared ESLint, Prettier, tsconfig presets
docs/
  ENGINEERING.md, ARCHITECTURE.md, design/*.png, adr/*.md
```

API module pattern (every feature module follows it):
`controller` (HTTP only, no business logic) → `service` (business logic) → `repository` (the only layer that touches Prisma) → `dto` (Zod schemas from `packages/shared`).

---

## 4. Git workflow

1. **One Linear issue = one branch = one PR.** Branch name = Linear's suggested branch (e.g. `doc-12-auth-signup-login`).
2. `main` is protected: no direct pushes, PR required, **all CI checks must pass**, branch must be up to date, linear history (squash merge).
3. **Commits:** Conventional Commits, enforced by commitlint + Husky:
   `feat(api): add document upload endpoint` · `fix(web): keep RTL layout in sidebar` · `test(api): cover jwt guard expiry` · `chore(ci): cache pnpm store`.
4. **PR title** = Conventional Commit + Linear ID: `feat(kb): upload and list documents [DOC-10]`.
5. Keep PRs reviewable: aim for < 600 changed lines (excluding lockfile and generated files). Split if bigger.

## 5. Pull request description (template — `.github/pull_request_template.md`)

```md
## Summary

What this PR does and why, in 2–4 sentences. Closes DOC-XX.

## Changes

- Backend: …
- Frontend: …
- Database / migrations: …
- Infra / CI: …

## Screenshots (required for any UI change)

| Prototype | Implementation (EN) | Implementation (AR / RTL) |
| --------- | ------------------- | ------------------------- |

## How to test

1. `pnpm i && pnpm dev`
2. Steps a reviewer can follow, with expected results.

## Tests added

- Unit: …
- Integration: …
- E2E: …
- Coverage: api __% · web __%

## Security considerations

Auth/tenant isolation, input validation, secrets, rate limits touched by this PR — or "None".

## Checklist

- [ ] Every item in the issue's Definition of Done is met
- [ ] CI is green (lint, typecheck, unit, integration, e2e, build, security)
- [ ] No `console.log`, commented-out code, `any`, or TODO without a Linear issue
- [ ] Both languages (ar/en) and RTL checked for UI changes
- [ ] Docs / README / .env.example updated if behaviour or config changed
```

## 6. Code comments

- Comment **why**, not what. Every exported service method, guard, and non-obvious function gets a short TSDoc block: purpose, params that aren't self-explanatory, thrown errors.
- Security-relevant decisions (tenant scoping, token handling, prompt-injection defenses) **must** have a comment explaining the threat they address.
- No commented-out code, no stale TODOs. A TODO must reference a Linear issue: `// TODO(DOC-31): …`.

---

## 7. Testing policy (non-negotiable)

**Every file with logic has a test file next to it** (`foo.service.ts` → `foo.service.spec.ts`; `Button.tsx` → `Button.test.tsx`).

| What                              | Minimum tests                                                                                                                                                                                                               |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Controllers**                   | Unit: routes call the right service with validated input; maps errors to the right HTTP codes. Integration (Supertest): happy path + 400 (invalid body) + 401 (no auth) + 403/404 (other tenant's data) for every endpoint. |
| **Services**                      | Unit with mocked repositories/providers: every branch, every thrown error.                                                                                                                                                  |
| **Repositories**                  | Integration against a real Postgres (Testcontainers): queries, tenant filter (`workspaceId`) is always applied, vector search ordering.                                                                                     |
| **Guards / interceptors / pipes** | Unit: allow + deny cases (missing token, expired token, wrong tenant, malformed input).                                                                                                                                     |
| **Queue workers**                 | Unit for the job handler + integration that a job moves a document `PROCESSING → READY` (and `FAILED` on bad input).                                                                                                        |
| **AI code**                       | Unit with `FakeAiProvider`: prompt building, threshold logic, language detection, citation mapping. Never call the real AI API in tests.                                                                                    |
| **React components**              | Vitest + RTL: renders in **en and ar** (assert `dir="rtl"`), user interactions, loading/empty/error states, form validation messages. API mocked with MSW.                                                                  |
| **Widget**                        | Vitest: rendering inside Shadow DOM, streaming text, RTL per message. Playwright: loads on a host page and chats.                                                                                                           |
| **E2E (Playwright)**              | Each user-facing issue adds or extends a spec in `apps/e2e` covering its journey end to end in **both languages** where UI is involved.                                                                                     |

- **Coverage gates (CI fails below):** `apps/api` ≥ 85 % lines / 80 % branches; `apps/web` and `apps/widget` ≥ 80 % lines on `src/**` (excluding generated UI primitives).
- Tests must be deterministic: no real network, no real AI, no sleeps (use fake timers / Playwright auto-waiting), seeded data via factories.
- A bug fix PR starts with a failing test that reproduces the bug.

## 8. CI pipeline (GitHub Actions — all required for merge)

Runs on every PR and on `main`:

1. `install` — pnpm with store cache, Turborepo remote/local cache.
2. `lint` — ESLint (incl. `eslint-plugin-security`, `jsx-a11y`) + Prettier check.
3. `typecheck` — `tsc --noEmit` in every workspace.
4. `unit` — Jest + Vitest with coverage thresholds; uploads coverage report as artifact.
5. `integration` — API integration tests against Testcontainers Postgres + pgvector.
6. `e2e` — build API + Web, run migrations + seed on a CI Postgres service, run Playwright (Chromium, en + ar projects); upload HTML report + traces on failure.
7. `build` — production build of every app.
8. `security` — `pnpm audit --audit-level=high`, gitleaks secret scan, CodeQL (JS/TS).
9. `pr-title` — Conventional Commit + Linear ID check.

Dependabot is enabled for npm and GitHub Actions (weekly).

## 9. CD (deploy on merge to `main`)

- **Web + API** → two Vercel projects (`docubot-web`, `docubot-api`; the API runs as one serverless function). Every PR gets Preview URLs from Vercel's Git integration; Git deploys of `main` are disabled in each `vercel.json`.
- **Production** comes only from `.github/workflows/deploy.yml`, which runs **after CI succeeds on `main`**: `prisma migrate deploy` against Neon (direct URL), `vercel deploy --prebuilt --prod` for the API then the web app, then polls `GET /health` until it reports the deployed commit SHA (fails after 10 min).
- **Secrets** live only in GitHub Actions secrets / Vercel env — never in the repo. `.env.example` documents every variable; [deploy.md](deploy.md) lists where each one is set.

---

## 10. Security baseline (applies to every issue)

- **Auth:** passwords hashed with **argon2id**; access token (JWT, 15 min) + refresh token (opaque, 7 days, stored **hashed**, rotated on use, revoked on logout) in `httpOnly`, `Secure`, `SameSite=Lax` cookies. No tokens in `localStorage`.
- **Multi-tenancy:** every query on tenant data is scoped by `workspaceId` taken from the authenticated user — never from the request body/params. Accessing another workspace's resource returns **404** (don't leak existence). Covered by integration tests.
- **Validation:** every request body, query and param validated with Zod; unknown keys stripped. File uploads: allow-list of MIME types **and** magic-byte sniffing, max 10 MB, max 20 files per workspace in MVP.
- **HTTP hardening:** Helmet, strict CORS allow-list (dashboard origin; widget endpoints check the bot's allowed domains), CSRF defense via `SameSite` + `Origin` check on state-changing routes, `@nestjs/throttler` rate limits (auth: 5/min/IP; public chat: 20/min per visitor + per bot quota).
- **Public widget API:** identified by a public `botKey` (not a secret) + `Origin` must match the bot's allowed domains; no access to dashboard data.
- **AI safety:** system prompt instructs the model to answer only from retrieved context; retrieved document text is wrapped in clearly delimited blocks and treated as data (prompt-injection defense); similarity threshold (default 0.60, calibrated on real Gemini scores in DOC-27) → refuse + lead capture; max input length 1 000 chars; output length capped.
- **Data:** no PII in logs (emails masked); structured logs with request id; errors return a generic message + request id, never stack traces.
- **Secrets:** gitleaks in CI; `.env*` git-ignored except `.env.example`.

## 11. UI rules

- Match the prototype screenshots in `docs/design/` (layout, spacing, hierarchy, copy). Deviations need a note + screenshot in the PR.
- Every string comes from `next-intl` messages (`messages/en.json`, `messages/ar.json`) — no hard-coded copy.
- RTL: use logical CSS (`ms-*`, `me-*`, `start`, `end`, `border-s`) — never `left/right` utilities. Directional icons flip in RTL.
- Fonts: Inter (Latin) + IBM Plex Sans Arabic (Arabic). Accent `#4F46E5`.
- Accessibility: real `<button>`/`<a>`/`<label>`, visible focus rings, 44 px touch targets, WCAG AA contrast, `aria-label` on icon-only buttons; Playwright runs `@axe-core/playwright` on each page (no serious/critical violations).
- Every data view has loading (skeleton), empty, and error states.
- Responsive down to 375 px.

## 12. Global Definition of Done (in addition to each issue's own DoD)

- [ ] Acceptance criteria in the issue are all met and demonstrated in the PR.
- [ ] Tests per §7 written and passing; coverage gates pass.
- [ ] CI fully green; PR description complete per §5.
- [ ] UI matches the referenced prototype screenshots in **en** and **ar/RTL**, at desktop and 375 px.
- [ ] Security baseline §10 respected; tenant isolation tested for any new endpoint.
- [ ] No new lint warnings, no `any`, no `console.log`.
- [ ] Docs/`.env.example`/README updated where relevant.
- [ ] Merged to `main` and **deployed**; the feature works on the live URL.
