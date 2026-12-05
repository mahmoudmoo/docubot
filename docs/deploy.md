# Deployment

Implements [Engineering Standards §9](ENGINEERING.md#9-cd-deploy-on-merge-to-main).

| What           | Where                                                    | Live URL                                                                            |
| -------------- | -------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Web (Next.js)  | Vercel project `docubot-web`, root `apps/web`            | https://docubot-web.vercel.app                                                      |
| API (NestJS)   | Vercel project `docubot-api`, root `apps/api` (function) | https://docubot-api.vercel.app — [`/health`](https://docubot-api.vercel.app/health) |
| Database       | Neon project `docubot`, region Frankfurt, `vector` on    | —                                                                                   |
| Vercel account | Hobby, team slug `mahmoud-ashraf2`                       | —                                                                                   |

## Environments

| Environment    | Triggered by                                                           | Web → API                                                                         | Database           |
| -------------- | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ------------------ |
| **Production** | `.github/workflows/deploy.yml` after CI is green on a push to `main`   | `NEXT_PUBLIC_API_URL=https://docubot-api.vercel.app`                              | Neon `main` branch |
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

| Variable       | Value / notes                                                                                                                                                                                   |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL` | Neon **pooled** connection string (`…-pooler…neon.tech/…?sslmode=require`). The app never uses the direct URL.                                                                                  |
| `AI_PROVIDER`  | `gemini`. The API refuses to boot in production with `fake` (DOC-5). Until DOC-11 the Gemini provider is a placeholder: AI endpoints fail, everything else works.                               |
| `LOG_LEVEL`    | `info`                                                                                                                                                                                          |
| `CORS_ORIGINS` | `https://docubot-web.vercel.app,https://docubot-web-*-mahmoud-ashraf2.vercel.app` (production + previews, see [CORS](#cors))                                                                    |
| `APP_VERSION`  | **Not set in the dashboard.** The workflow passes the commit SHA per deployment (`--env`); Git-based previews fall back to Vercel's `VERCEL_GIT_COMMIT_SHA`; locally it is the package version. |

`NODE_ENV=production` is set by Vercel. `API_PORT` is ignored on Vercel (the runtime owns the socket).

### Vercel — `docubot-web`

| Variable              | Production / Preview                                                                 |
| --------------------- | ------------------------------------------------------------------------------------ |
| `NEXT_PUBLIC_API_URL` | `https://docubot-api.vercel.app` (inlined at build time — rebuild after changing it) |

### GitHub — repository secrets (Settings → Secrets and variables → Actions)

| Secret                  | Used by                           | How to get it                                                            |
| ----------------------- | --------------------------------- | ------------------------------------------------------------------------ |
| `VERCEL_TOKEN`          | `deploy.yml` (Vercel CLI)         | Vercel → Account Settings → Tokens, scoped to the `mahmoud-ashraf2` team |
| `VERCEL_ORG_ID`         | `deploy.yml`                      | Vercel team settings → Team ID (`team_…`)                                |
| `VERCEL_PROJECT_ID_API` | `deploy.yml`                      | `docubot-api` → Settings → General → Project ID                          |
| `VERCEL_PROJECT_ID_WEB` | `deploy.yml`                      | `docubot-web` → Settings → General → Project ID                          |
| `DIRECT_URL`            | `deploy.yml`, migration step only | Neon → Connection details → **un**-pooled connection string              |

CI on pull requests uses none of these.

## Serverless constraints (API on Vercel)

The Nest app runs as a single Vercel Function (zero-config NestJS: `src/main.ts` is the entrypoint,
`app.listen()` is intercepted by the runtime). `apps/api/vercel.json` builds `@docubot/shared` first through
Turborepo, then Vercel compiles and traces the API with its own TypeScript step.

- **Request body limit: 4.5 MB** per request (Vercel platform limit; bigger bodies get `413` before Nest
  sees them). DOC-10 uploads must stay below it — cap uploads at ~4 MB, or upload to object storage directly.
- **Response duration:** Hobby functions run up to 300 s with Fluid compute; SSE answers (DOC-13) must
  finish well within that.
- **No in-memory state across requests.** Instances are reused (Fluid compute) but can disappear at any
  time and run in parallel. Rate limits, sessions and caches must live in Postgres or cookies.
- **Database connections:** use the Neon **pooled** URL (`DATABASE_URL`). Each instance keeps a small `pg`
  pool; PgBouncer on Neon's side absorbs many concurrent instances. Migrations need the direct URL.
- **Cold starts:** the first request after idle boots Nest (~1–2 s).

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
3. **App secrets** (JWT keys from DOC-7, Gemini key from DOC-11): change them in Vercel, then redeploy as
   above.

If a secret leaked into Git history: rotate it first, then clean history; gitleaks in CI blocks new leaks.

## Verifying a release

```sh
curl -s https://docubot-api.vercel.app/health         # {"status":"ok","version":"<merge commit sha>",...}
curl -s https://docubot-api.vercel.app/health/ready   # {"status":"ok","database":"ok"} (503 if Neon is unreachable)
gh run list --workflow=deploy.yml --limit 5      # success after green CI, skipped after red CI
```
