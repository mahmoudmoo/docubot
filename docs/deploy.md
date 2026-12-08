# Deployment

Implements [Engineering Standards §9](ENGINEERING.md#9-cd-deploy-on-merge-to-main).

| What           | Where                                                    | Live URL                                                                              |
| -------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Web (Next.js)  | Vercel project `docubot-web`, root `apps/web`            | https://docubot-web.vercel.app                                                        |
| API (NestJS)   | Vercel project `docubot-api`, root `apps/api` (function) | `https://docubot-api.vercel.app` — [`/health`](https://docubot-api.vercel.app/health) |
| Database       | Neon project `docubot`, region Frankfurt, `vector` on    | —                                                                                     |
| Vercel account | Hobby, team slug `mahmoud-ashraf2`                       | —                                                                                     |

## Environments

| Environment    | Triggered by                                                           | Web → API                                                                         | Database           |
| -------------- | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ------------------ |
| **Production** | `.github/workflows/deploy.yml` after CI is green on a push to `main`   | `/api/*` proxied to `NEXT_PUBLIC_API_URL=https://docubot-api.vercel.app`          | Neon `main` branch |
| **Preview**    | Vercel's Git integration, on every push to a PR branch (both projects) | Production API (`NEXT_PUBLIC_API_URL` Preview value), allowed by the CORS pattern | Neon `main` branch |
| **Local**      | `pnpm dev`                                                             | `http://localhost:4000`                                                           | Docker `db`        |

Vercel posts the preview URLs as a comment and a check on every PR. Preview deployments are behind
Vercel Authentication (Hobby default), so open them while signed in to Vercel.

Preview **web** builds talk to the **production API**: the API has no preview-only behaviour yet, and
production CORS allows the preview hostnames (see [CORS](#cors)). Preview **API** builds also exist (useful
to check that a PR's API builds and boots on Vercel) but share the production database, so never point a
preview at destructive test flows. A separate Neon branch for previews is a later improvement.

### Why production does not come from Vercel's Git integration

Both `apps/web/vercel.json` and `apps/api/vercel.json` set `git.deploymentEnabled.main = false`. Vercel
therefore never builds `main` on its own; production only comes from `deploy.yml`, which runs **after**
the `CI` workflow concluded with `success` for that exact commit. A red CI on `main` produces a
skipped `Deploy` run and nothing is released.

## The deploy workflow

`.github/workflows/deploy.yml` (job `deploy`, GitHub environment `production`):

1. **Gate.** Trigger `workflow_run` of `CI` (`completed`). The job runs only if the run concluded
   `success`, was a `push` to `main` in this repository. `workflow_dispatch` re-deploys `main` by hand
   (refused on other branches).
2. **Checkout** the exact `head_sha` CI tested, install with the lockfile.
3. **Migrate.** `pnpm --filter @docubot/api db:migrate` (`prisma migrate deploy`) with `DIRECT_URL`. Only this
   step sees `DIRECT_URL`.
4. **API.** `vercel pull` → `vercel build --prod` → `vercel deploy --prebuilt --prod --env APP_VERSION=<sha>`.
5. **Smoke test.** `scripts/wait-for-health.mjs` polls `https://docubot-api.vercel.app/health` every 10 s
   until it answers 200 **and** `version` equals the deployed SHA; fails the job after 10 minutes. Then
   `GET /health/ready` must answer 200, proving the new build reaches Neon through the pooled URL.
6. **Web.** Same three Vercel commands for `docubot-web`, then a `curl --fail` of the home page.

Deploys are serialized (`concurrency: deploy-production`, never cancelled mid-way).

### Required reviewers (optional)

The job uses the GitHub environment `production`. To require a manual approval before each release:
_Settings → Environments → production → Required reviewers_ (add yourself), optionally a wait timer and
"Deployment branches: `main` only". The secrets below can also be moved into that environment so only
this job can read them (delete the repo-level copies afterwards).

## Environment variables

Values are never committed. `.env.example` documents every variable with a safe local default.

### Vercel — `docubot-api` (Production + Preview, marked _Sensitive_)

| Variable                     | Value / notes                                                                                                                                                                                                                                                                                                                  |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `DATABASE_URL`               | Neon **pooled** connection string (`…-pooler…neon.tech/…?sslmode=require`). The app never uses the direct URL.                                                                                                                                                                                                                 |
| `AI_PROVIDER`                | `gemini`. The API refuses to boot in production with `fake` (DOC-5). Embeddings (DOC-11) and chat answers (DOC-13) use Gemini.                                                                                                                                                                                                 |
| `GEMINI_API_KEY`             | **Secret, runtime only. Required with `AI_PROVIDER=gemini`** (the API refuses to boot without it). Google AI Studio key; used only server-side in the `x-goog-api-key` header to `generativelanguage.googleapis.com`, never logged.                                                                                            |
| `GEMINI_EMBEDDING_MODEL`     | Optional, runtime. Defaults to `gemini-embedding-001` (asked for 768-dim vectors). Change only together with a re-index.                                                                                                                                                                                                       |
| `GEMINI_CHAT_MODEL`          | Optional, runtime (not a secret). Defaults to `gemini-3.5-flash-lite` (fast first token, minimal thinking so the 400-token output cap is spent on the answer). Set only to switch models.                                                                                                                                      |
| `CRON_SECRET`                | **Secret**, runtime only, ≥ 16 chars; needed by the [live demo](#live-demo) seed (same value as the GitHub secret). Vercel Cron sends it as `Authorization: Bearer …` to `GET /internal/ingestion/drain` (daily safety net). Unset: that route answers 401 to everyone; uploads and dashboard polling still process documents. |
| `LOG_LEVEL`                  | `info`                                                                                                                                                                                                                                                                                                                         |
| `CORS_ORIGINS`               | `https://docubot-web.vercel.app,https://docubot-web-*-mahmoud-ashraf2.vercel.app` (production + previews, see [CORS](#cors))                                                                                                                                                                                                   |
| `JWT_ACCESS_SECRET`          | **Required.** Signs access tokens (HS256), ≥ 32 chars. Generate: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`. Use different values for Production and Preview. The API refuses to boot without it, or with the `.env.example` placeholder.                                                |
| `JWT_ACCESS_SECRET_PREVIOUS` | Optional, only during a [rotation](#secret-rotation).                                                                                                                                                                                                                                                                          |
| `AUTH_RATE_LIMIT`            | Leave unset (defaults to 5 requests/min/IP on signup, login, refresh; production rejects values above 5).                                                                                                                                                                                                                      |
| `WIDGET_BOT_DAILY_LIMIT`     | Optional, runtime (not a secret). Widget messages per bot per day across all visitors (default 2000). Raise only for a customer with real traffic; per-visitor limits (20/min, 200/day) are fixed. See [widget.md](widget.md#security-model).                                                                                  |
| `APP_VERSION`                | **Not set in the dashboard.** The workflow passes the commit SHA per deployment (`--env`); Git-based previews fall back to Vercel's `VERCEL_GIT_COMMIT_SHA`; locally it is the package version.                                                                                                                                |

`NODE_ENV=production` and `VERCEL=1` are set by Vercel. `API_PORT` is ignored on Vercel (the runtime owns the socket).
`VERCEL=1` makes the API trust `X-Forwarded-For` (Vercel's edge overwrites it), so rate limits see the real client IP.

### Vercel — `docubot-web`

| Variable                   | Production / Preview                                                                                                                                                                                                                                                                                                                                                                          |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_API_URL`      | `https://docubot-api.vercel.app` — destination of the `/api/*` proxy, baked in at build time (rebuild after changing it)                                                                                                                                                                                                                                                                      |
| `NEXT_PUBLIC_SITE_URL`     | **Optional — leave unset.** Public origin used for canonical and `hreflang` URLs, Open Graph and the sitemap; defaults to `https://docubot-web.vercel.app`. If you set it (e.g. a custom domain): a plain **Config** variable, never _Sensitive_, and rebuild.                                                                                                                                |
| `NEXT_PUBLIC_DEMO_BOT_KEY` | **Optional — leave unset.** Public key the demo page embeds. Unset, it is `DEMO_BOT_PUBLIC_KEY` from `packages/shared`, which is also what `pnpm seed:demo` gives the demo bot. If you ever set it: a plain **Config** variable (never _Sensitive_ — sensitive values are not available to the prebuilt `vercel build`), and set the GitHub variable `DEMO_BOT_PUBLIC_KEY` to the same value. |

### GitHub — repository secrets (Settings → Secrets and variables → Actions)

| Secret                  | Used by                                            | How to get it                                                            |
| ----------------------- | -------------------------------------------------- | ------------------------------------------------------------------------ |
| `VERCEL_TOKEN`          | `deploy.yml` (Vercel CLI)                          | Vercel → Account Settings → Tokens, scoped to the `mahmoud-ashraf2` team |
| `VERCEL_ORG_ID`         | `deploy.yml`                                       | Vercel team settings → Team ID (`team_…`)                                |
| `VERCEL_PROJECT_ID_API` | `deploy.yml`                                       | `docubot-api` → Settings → General → Project ID                          |
| `VERCEL_PROJECT_ID_WEB` | `deploy.yml`                                       | `docubot-web` → Settings → General → Project ID                          |
| `DIRECT_URL`            | `deploy.yml`, migration step only; `seed-demo.yml` | Neon → Connection details → **un**-pooled connection string              |
| `CRON_SECRET`           | `seed-demo.yml` (calls the API's drain route)      | The **same value** as `CRON_SECRET` in Vercel `docubot-api`              |

Optional repository **variable** (Settings → Secrets and variables → Actions → Variables): `DEMO_BOT_PUBLIC_KEY`, only
if `NEXT_PUBLIC_DEMO_BOT_KEY` is set in Vercel (same value).

CI on pull requests uses none of these.

## Live demo

The public demo ([/en/demo](https://docubot-web.vercel.app/en/demo), [/ar/demo](https://docubot-web.vercel.app/ar/demo),
DOC-24) is a fictional clinic page served by `docubot-web` that embeds the real `/widget.js` with the demo bot's
public key. The bot lives in its own workspace in the production database, created by `pnpm seed:demo`
(`apps/api/prisma/seed-live-demo.ts`):

- **Deterministic key.** The page and the seed both default to `DEMO_BOT_PUBLIC_KEY` (`packages/shared/src/demo.ts`),
  so there is no generated key to copy. It is public by design, like every bot key; the allow-list (`docubot-web.vercel.app`
  only) and the rate limits protect it.
- **Safe on production.** It only ever writes the demo workspace (owner `live-demo@smilecare.example`, which has no
  usable password, so nobody can log in to it). It stops without writing anything if that email belongs to a real
  account or the key belongs to another workspace. Re-runs keep already ingested documents (no embedding cost) and
  re-create only new, changed or failed ones.
- **Real embeddings without exposing the Gemini key.** The seed stores the documents as `PROCESSING` and queues
  `ingest-document` jobs, like an upload. The deployed API embeds them with Gemini when its drain route is called; the
  workflow calls `GET /internal/ingestion/drain` with `CRON_SECRET` until every document is `READY`.
- **Stricter limits** on the demo bot (`Bot.widgetVisitorPerMinute = 10`, `Bot.widgetDailyLimit = 500`), and a banner
  saying the clinic is fictional and conversations may be reviewed.

**Owner steps (once, after the PR that adds it is merged and deployed):**

1. Vercel → `docubot-api` → Settings → Environment Variables: make sure `CRON_SECRET` exists for Production
   (Secret, ≥ 16 chars, e.g. `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`). If you
   add or change it, redeploy (_Actions → Deploy → Run workflow_ on `main`).
2. GitHub → Settings → Secrets and variables → Actions → New repository secret `CRON_SECRET` with the same value.
3. GitHub → Actions → **Seed live demo** → Run workflow (branch `main`, keep `allowed_domains` =
   `docubot-web.vercel.app`). It ends with a smoke test of the widget config and the demo page.
4. Open https://docubot-web.vercel.app/en/demo and /ar/demo and ask a few questions in each language.

Re-run step 3 whenever the fixtures in `apps/api/prisma/fixtures/` change. To remove the demo, delete the user
`live-demo@smilecare.example` in Neon (cascades to its workspace, bot, documents and conversations).

Locally: `pnpm db:up && pnpm db:migrate`, then `DEMO_ALLOWED_DOMAINS=localhost pnpm seed:demo` and, with the API
running with a `CRON_SECRET`, add `DEMO_DRAIN_URL=http://localhost:4000/internal/ingestion/drain CRON_SECRET=…` to
ingest the documents (fake AI by default). The E2E suite does exactly this.

## Serverless constraints (API on Vercel)

The Nest app runs as a single Vercel Function (zero-config NestJS preset, `app.listen()` is intercepted by
the runtime). `apps/api/vercel.json` runs the API's Turborepo build (`@docubot/shared`, then `nest build`,
then `scripts/bundle-function.mjs`) and sets `"outputDirectory": "dist/function"`, so the preset takes the
bundled `dist/function/main.cjs` as the entrypoint instead of compiling `src/main.ts` itself. Vercel then
traces the few packages left outside the bundle (Prisma, `pg`, `pg-boss`, `argon2`, `pino`, `unpdf`,
`mammoth`, `swagger-ui-dist`). Locally (`pnpm dev`, `pnpm start`) the unbundled `nest build` output runs as
before. Why: [ADR 0006](adr/0006-bundle-api-function-for-vercel.md).

- **Request body limit: 4.5 MB** per request (Vercel platform limit; bigger bodies get `413` before Nest
  sees them). Document uploads (DOC-10) are therefore capped at **4 MB per file** (`MAX_DOCUMENT_BYTES`,
  checked by the dashboard and the API) and the dashboard sends one file per request. Raising the limit means
  uploading to object storage directly instead of through the function.
- **Response duration:** Hobby functions run up to 300 s with Fluid compute. A chat answer (SSE, DOC-13) is
  bounded by a 15 s embedding budget plus a 30 s generation timeout. Vercel Functions stream `res.write()`
  chunks as they are written; the stream sets `Cache-Control: no-cache, no-transform` and
  `X-Accel-Buffering: no` so the Next.js `/api` rewrite and any proxy pass it through uncompressed and
  unbuffered.
- **No in-memory state across requests.** Instances are reused (Fluid compute) but can disappear at any
  time and run in parallel. Rate limits, sessions and caches must live in Postgres or cookies.
- **Database connections:** use the Neon **pooled** URL (`DATABASE_URL`). Each instance keeps a small `pg`
  pool; PgBouncer on Neon's side absorbs many concurrent instances. Migrations need the direct URL.
- **Background jobs (pg-boss) without a worker process:** there is no long-running process for
  `boss.work()` and Hobby cron runs at most once a day, so the `ingest-document` queue is drained on
  demand: right after an upload (`waitUntil` keeps the instance alive after the response), whenever the
  dashboard polls `GET /documents` while a document is `PROCESSING`, and by a daily Vercel Cron
  (`GET /internal/ingestion/drain`, 03:00 UTC, needs `CRON_SECRET`). A drain processes 2 jobs at a time
  within a 270 s budget (function limit 300 s on Hobby with Fluid compute), 90 s per attempt, and fails
  documents stuck `PROCESSING` > 15 min with `TIMEOUT`. pg-boss runs without timers (`supervise: false`,
  `schedule: false`, 2-connection pool over `DATABASE_URL`); maintenance runs explicitly at the start of
  each drain. pg-boss creates its own `pgboss` schema on first use. Details: [ARCHITECTURE.md → Ingestion](ARCHITECTURE.md#ingestion).
- **Cold starts:** the first request after idle boots Nest (~1–2 s).
- **No `require(esm)` inside the function (DOC-30).** NestJS 12 is ESM-only and the API compiles to
  CommonJS. Plain Node ≥ 22.12 loads ESM through `require()`, but Vercel's function launcher patches
  `Module._load`, and there the same `require()` fails with `ERR_REQUIRE_ESM` (every request answered
  `500 FUNCTION_INVOCATION_FAILED`). The bundle inlines NestJS and the CommonJS packages that require it
  (`@nestjs/throttler`, `nestjs-pino`), so nothing ESM is ever `require()`d. ESM-only packages left
  outside the bundle (`pg-boss`, `unpdf`) are loaded with a native `import()`. CI's `build` job runs
  `pnpm --filter @docubot/api smoke:function`, which boots the bundle with `--no-experimental-require-module`
  and fails if it still needs `require(esm)`. A new dependency that is ESM-only and imported statically
  must be inlined, not added to `EXTERNAL` in `scripts/bundle-function.mjs`.

## Sessions across two Vercel projects

Web and API are different **sites** (`vercel.app` is on the Public Suffix List), so cookies the API set
on its own host would be third-party for the dashboard: `SameSite=Lax` cookies would never ride along on
`fetch`, and the web proxy (`src/proxy.ts`) could not see them. The web app therefore proxies **`/api/*` → API**
(`rewrites` in `apps/web/next.config.ts`). The browser only ever talks to the web origin, the session
cookies are first-party there, and the API's `OriginGuard` sees the dashboard `Origin`, which must be in
`CORS_ORIGINS`.

| Cookie          | Flags                                               | Lifetime | Purpose                                              |
| --------------- | --------------------------------------------------- | -------- | ---------------------------------------------------- |
| `access_token`  | `HttpOnly; Secure; SameSite=Lax; Path=/`            | 15 min   | JWT checked by the API on every request              |
| `refresh_token` | `HttpOnly; Secure; SameSite=Strict; Path=/api/auth` | 7 days   | Opaque, rotated on each use, stored hashed           |
| `has_session`   | `HttpOnly; Secure; SameSite=Lax; Path=/`            | 7 days   | Hint for the web `src/proxy.ts` only; grants nothing |

Nothing session-related lives in memory: tokens are in cookies and Postgres (`RefreshToken`), and the
auth rate limits are counted in Postgres (`RateLimitBucket`), so any serverless instance can serve any
request. `AUTH_COOKIE_PATH_PREFIX` (default `/api`) must match the proxy path.

## CORS

`CORS_ORIGINS` is a comma-separated list. Each entry is an exact origin, or an origin with **one** `*`
inside the first host label, which matches lowercase letters, digits and dashes (never a dot):

```
https://docubot-web.vercel.app,https://docubot-web-*-mahmoud-ashraf2.vercel.app
```

The pattern covers Vercel's preview hostnames `docubot-web-<hash>-mahmoud-ashraf2.vercel.app` and
`docubot-web-git-<branch>-mahmoud-ashraf2.vercel.app`. Broad patterns such as `https://*.vercel.app` are
rejected at boot. Residual risk: another Vercel user could name a project so that its hostname fits the
pattern; once a custom domain exists, switch previews to `*.preview.<domain>` and drop this pattern.

## Rollback

- **Code:** Vercel → project → Deployments → pick the last good production deployment → **Instant
  Rollback** (seconds, no rebuild). Do it for `docubot-api` and, if needed, `docubot-web`. Then revert the
  bad commit on `main` through a PR so the next deploy does not bring it back. After an Instant Rollback, Vercel
  stops assigning the production domain to new deployments until you **Undo Rollback** (or promote a
  deployment) in the dashboard; until then `deploy.yml` still builds, but its health check times out.
- **Database:** migrations are **not** rolled back automatically. Write them expand → migrate → contract
  (add new columns/tables first, remove old ones in a later release) so the previous API version keeps
  working against the new schema and an Instant Rollback is always safe. If a migration itself is wrong,
  fix forward with a new migration; for data loss, use Neon's point-in-time restore (branch from a
  timestamp, verify, then swap the connection strings).

## Secret rotation

1. **Neon password:** Neon → Roles → reset password. Update `DATABASE_URL` (pooled) in Vercel
   `docubot-api` (Production + Preview) and `DIRECT_URL` in GitHub. Redeploy: _Actions → Deploy → Run
   workflow_ on `main` (env changes apply only to new deployments).
2. **Vercel token:** create a new token, update `VERCEL_TOKEN` in GitHub, run the Deploy workflow once to
   prove it works, then delete the old token.
3. **JWT signing secret** (no forced logout): in Vercel `docubot-api`, copy the current
   `JWT_ACCESS_SECRET` into `JWT_ACCESS_SECRET_PREVIOUS`, set a new `JWT_ACCESS_SECRET`, redeploy. Tokens
   signed with either value are accepted. After 15 minutes (one access-token lifetime) delete
   `JWT_ACCESS_SECRET_PREVIOUS` and redeploy again. For a suspected leak skip the grace period: replace the
   secret without setting the previous one (every user re-authenticates through their refresh token).
4. **Gemini API key / `CRON_SECRET`:** create the new value (Google AI Studio → API keys; or a random
   string for `CRON_SECRET`), change it in Vercel `docubot-api` (Production + Preview), redeploy as above,
   then delete the old Gemini key in AI Studio.

If a secret leaked into Git history: rotate it first, then clean history; gitleaks in CI blocks new leaks.

## Verifying a release

```sh
curl -s https://docubot-api.vercel.app/health         # {"status":"ok","version":"<merge commit sha>",...}
curl -s https://docubot-api.vercel.app/health/ready   # {"status":"ok","database":"ok"} (503 if Neon is unreachable)
gh run list --workflow=deploy.yml --limit 5      # success after green CI, skipped after red CI
```
