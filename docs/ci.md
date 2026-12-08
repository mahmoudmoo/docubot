# CI pipeline

Implements [Engineering Standards §8](ENGINEERING.md#8-ci-pipeline-github-actions--all-required-for-merge).
Every pull request and every push to `main` runs the gates below. All of them are **required status
checks** on `main`, so a PR cannot be merged while any of them is red, pending, or out of date.

| Workflow                         | Triggers                                         | Jobs (= required check names)                                                                         |
| -------------------------------- | ------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `.github/workflows/ci.yml`       | `pull_request`, push to `main`                   | `setup`, `lint`, `typecheck`, `unit`, `integration`, `e2e`, `build`, `lighthouse`, `security`         |
| `.github/workflows/pr-title.yml` | PR opened / edited / synchronized / (un)labelled | `pr-title`                                                                                            |
| `.github/workflows/docs.yml`     | `pull_request`/push touching `*.md`, weekly      | `links` (lychee over every Markdown file; blocks PRs, only warns on push)                             |
| `.github/workflows/zap.yml`      | manual, weekly                                   | `zap` (OWASP ZAP passive baseline of the deployed sites; report-only, see [SECURITY.md](SECURITY.md)) |
| `.github/workflows/codeql.yml`   | `pull_request`, push to `main`, weekly (Mon)     | `codeql`                                                                                              |

After CI succeeds on `main`, `.github/workflows/deploy.yml` releases that commit (not a PR check; see
[deploy.md](deploy.md)).

Shared settings:

- **Concurrency:** one run per PR; a new push cancels the outdated run. Runs on `main` are never cancelled.
- **Timeouts:** every job has `timeout-minutes` (5–20).
- **Permissions:** `contents: read` by default. Only `security` (`pull-requests: read`, for gitleaks) and
  `codeql` (`security-events: write`, to upload results) get more. PR CI uses no secrets, and runs
  triggered from forks get a read-only token and no secrets.
- **Caching:** `.github/actions/setup-workspace` installs pnpm (version from `packageManager`) and Node
  (from `.nvmrc`), restores the pnpm store cache, runs `pnpm install --frozen-lockfile`, and restores a
  per-job Turborepo cache (`.turbo/cache`), so unchanged packages replay their previous results.

## Jobs and how to reproduce them locally

Run everything from the repo root after `pnpm install`.

| Job           | What it checks                                                                                                                                                                                                                                                                                                                                                                                                                                    | Locally                                                                                 |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `setup`       | Lockfile installs cleanly (`--frozen-lockfile`); warms the pnpm store cache for the parallel jobs.                                                                                                                                                                                                                                                                                                                                                | `pnpm install --frozen-lockfile`                                                        |
| `lint`        | ESLint in every workspace with `--max-warnings=0`, then `prettier --check .`.                                                                                                                                                                                                                                                                                                                                                                     | `pnpm lint` (fix formatting with `pnpm format`)                                         |
| `typecheck`   | `tsc --noEmit` in every workspace.                                                                                                                                                                                                                                                                                                                                                                                                                | `pnpm typecheck`                                                                        |
| `unit`        | Jest (api) + Vitest (web, widget, shared) with coverage. Fails below the thresholds in each workspace's test config (api ≥ 85 % lines / 80 % branches; web, widget ≥ 80 %). Writes a coverage table to the job summary and uploads every `coverage/` as the `coverage` artifact.                                                                                                                                                                  | `pnpm test` — HTML reports in `apps/*/coverage/lcov-report` / `coverage/index.html`     |
| `integration` | API integration tests (`*.int-spec.ts`): boots the real Nest app and hits it over HTTP; Testcontainers Postgres from DOC-3 on (Docker is available on `ubuntu-latest`).                                                                                                                                                                                                                                                                           | `pnpm test:integration` (Docker Desktop running once Testcontainers is used)            |
| `e2e`         | Starts a `pgvector/pgvector:pg16` service, builds api + web; Playwright's `globalSetup` resets + seeds the `docubot_e2e` database, then both production builds start (API with `AI_PROVIDER=fake`) and every spec runs in the `chromium-en`, `chromium-ar` (and `@smoke` → `mobile`) projects. Always uploads the HTML report (with traces, videos and screenshots on failure) as the `playwright-report` artifact. See [testing.md](testing.md). | `pnpm db:up`, `pnpm --filter @docubot/e2e install:browsers` once, then `pnpm test:e2e`  |
| `lighthouse`  | Builds the web app, starts it and runs `lhci autorun` ([`lighthouserc.json`](../lighthouserc.json)): `/en` and `/ar` on mobile emulation, 3 runs each; fails below 95 performance or under 100 accessibility / best practices / SEO. Uploads `lighthouse-report`.                                                                                                                                                                                 | `pnpm lighthouse` (needs Chrome)                                                        |
| `build`       | Production build of every app and package.                                                                                                                                                                                                                                                                                                                                                                                                        | `pnpm build`                                                                            |
| `security`    | `pnpm audit --audit-level=high` (fails on any high/critical advisory) and a gitleaks secret scan of the commits.                                                                                                                                                                                                                                                                                                                                  | `pnpm audit --audit-level=high`; `gitleaks git .` if gitleaks is installed              |
| `pr-title`    | PR title is a Conventional Commit with an allowed scope and ends with the Linear id, e.g. `feat(api): add upload endpoint [DOC-10]`. It becomes the squash commit on `main`. Dependabot PRs (label `dependencies`) are exempt.                                                                                                                                                                                                                    | Same rules as the `commit-msg` hook (`commitlint.config.mjs`) plus the `[DOC-n]` suffix |
| `codeql`      | CodeQL `security-extended` queries for JavaScript/TypeScript; findings appear under _Security → Code scanning_.                                                                                                                                                                                                                                                                                                                                   | Not run locally                                                                         |

### Reading a failure

- **Coverage:** open the run's _Summary_ for the coverage table, or download the `coverage` artifact.
- **E2E:** download `playwright-report`, unzip, then `pnpm --filter @docubot/e2e exec playwright show-report <dir>/playwright-report`
  or open a trace with `playwright show-trace <trace.zip>`.
- **Audit:** if the vulnerable package is transitive and its parent hasn't shipped a fix, add a scoped
  override under `pnpm.overrides` in the root `package.json` (e.g. `"next>postcss": "^8.5.18"`) instead of
  lowering the audit level.

## Dependabot

`.github/dependabot.yml` opens weekly PRs for npm (root lockfile, minor + patch grouped into one PR) and
GitHub Actions. Their titles are `chore(deps…): …`; they carry the `dependencies` label, which exempts them
from the `[DOC-n]` title rule. They must pass every other gate like any PR.

## Repository settings (applied)

These are set on GitHub and were applied with the GitHub CLI (`gh`, authenticated as a repo admin).

### Merge options

_Settings → General → Pull Requests_: only **Allow squash merging** enabled; **Automatically delete head branches** on.

```sh
gh api -X PATCH repos/mahmoudmoo/docubot \
  -F allow_squash_merge=true -F allow_merge_commit=false -F allow_rebase_merge=false \
  -F delete_branch_on_merge=true -f squash_merge_commit_title=PR_TITLE
```

### Branch protection on `main`

_Settings → Branches → Branch protection rules → `main`_:

- Require a pull request before merging; dismiss stale approvals when new commits are pushed
  (0 required approvals while the project has a single maintainer).
- Require status checks to pass, **require branches to be up to date**, required checks:
  `setup`, `lint`, `typecheck`, `unit`, `integration`, `e2e`, `build`, `lighthouse`, `security`, `pr-title`, `codeql`.
- Require linear history; block force pushes and deletions.
- Do not allow bypassing the above (enforced for administrators too).

```sh
gh api -X PUT repos/mahmoudmoo/docubot/branches/main/protection --input - <<'EOF'
{
  "required_status_checks": {
    "strict": true,
    "checks": [
      { "context": "setup" }, { "context": "lint" }, { "context": "typecheck" },
      { "context": "unit" }, { "context": "integration" }, { "context": "e2e" },
      { "context": "build" }, { "context": "security" }, { "context": "pr-title" },
      { "context": "codeql" }
    ]
  },
  "enforce_admins": true,
  "required_pull_request_reviews": {
    "dismiss_stale_reviews": true,
    "required_approving_review_count": 0
  },
  "restrictions": null,
  "required_linear_history": true,
  "allow_force_pushes": false,
  "allow_deletions": false,
  "required_conversation_resolution": true
}
EOF
```

When you add, rename or remove a CI job, update the `checks` list above and re-run the command —
a renamed job would otherwise leave a required check that never reports, blocking every PR.

Screenshots of the applied settings as of DOC-2: [rules](ci/branch-protection-rules.jpg), [required checks](ci/branch-protection-required-checks.jpg).
