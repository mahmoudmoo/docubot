# Testing guide

How DocuBot is tested, with a focus on the Playwright E2E harness in `apps/e2e`.
The rules (what must be tested, coverage gates) live in [ENGINEERING.md §7](ENGINEERING.md#7-testing-policy-non-negotiable);
this page is the how-to.

| Layer       | Tool                       | Command                 | Where                                       |
| ----------- | -------------------------- | ----------------------- | ------------------------------------------- |
| Unit        | Jest (api), Vitest (web)   | `pnpm test`             | next to the code: `*.spec.ts`, `*.test.tsx` |
| Integration | Jest + Supertest + Testcon | `pnpm test:integration` | `apps/api/test/**/*.int-spec.ts`            |
| E2E         | Playwright + axe-core      | `pnpm test:e2e`         | `apps/e2e/tests/*.spec.ts`                  |

## No real AI, ever

Tests never call a paid AI API. Three layers enforce it:

1. **`FakeAiProvider`** (`apps/api/src/ai/fake-ai.provider.ts`) implements both `EmbeddingProvider` and
   `LlmProvider`. Embeddings are deterministic 768-dim bag-of-words hashes (texts sharing words score
   higher); answers quote the top retrieved chunk in the question's language (Arabic-script detection)
   and stream word by word. Code depends on the `EMBEDDING_PROVIDER` / `LLM_PROVIDER` tokens from
   `AiModule`, never on a concrete class.
2. **Env guard.** `AI_PROVIDER` defaults to `fake` outside production; Jest forces it in
   `apps/api/test/force-fake-ai.ts`, and the Playwright config and global setup pin it for the API and
   the seed. The env schema refuses to boot production with `fake` (and without an explicit value).
3. **Grep guard.** `pnpm check:no-real-ai` (part of `pnpm lint`, so it runs in CI) fails if a test file
   or workflow imports an AI SDK, names a real AI host, or sets `AI_PROVIDER` to anything but `fake`.

## Running the E2E suite

```sh
pnpm db:up                                       # Postgres + pgvector on :5432
pnpm --filter @docubot/e2e install:browsers      # once per machine
pnpm test:e2e                                    # builds api + web, then runs Playwright
```

What happens:

1. Turborepo builds the API and web app (production builds).
2. Playwright's `webServer` starts the API on `:4000` (`NODE_ENV=test`, `AI_PROVIDER=fake`, E2E
   database), the web app on `:3000` (`next start`, which also serves the built `widget.js`) and a
   stand-in customer website on `:5173` (`apps/e2e/support/host-site.mjs`) that embeds the widget. The
   widget spec opens it as `localhost:5173` (an allowed domain) and as `127.0.0.1:5173` (not allowed).
3. `globalSetup` (`apps/e2e/global-setup.ts`) runs `prisma migrate reset --force` + seed on the
   **`docubot_e2e`** database — a separate database, so your dev data in `docubot` is never touched.
   Every run starts from the same Smile Care demo.
4. Specs run in three projects: `chromium-en` (`en-US`), `chromium-ar` (`ar-EG`) and, for specs tagged
   `@smoke`, `mobile` (375×812).

Locally, already-running servers on `:3000`/`:4000` are reused (`reuseExistingServer`). Stop `pnpm dev`
first, or the specs will hit your dev API and its database instead of the freshly seeded one.

Overrides (all optional): `E2E_WEB_URL`, `E2E_API_URL`, `E2E_DATABASE_URL`, `E2E_OWNER_PASSWORD`,
`E2E_HOST_SITE_URL`.

Useful variants:

```sh
pnpm --filter @docubot/e2e exec playwright test --project=chromium-ar     # one project
pnpm --filter @docubot/e2e exec playwright test tests/home.spec.ts        # one file
pnpm --filter @docubot/e2e exec playwright test --grep @smoke             # by tag
```

(These skip the Turborepo build step: run `pnpm build` first after changing app code.)

## Writing a spec

```ts
import { expect, test } from '../fixtures';
import { HomePage } from '../pages/home.page';
import { expectNoA11yViolations } from '../support/a11y';

test.describe('home page', { tag: '@smoke' }, () => {
  test('renders the heading', async ({ page }) => {
    const home = new HomePage(page);
    await home.goto();

    await expect(home.heading).toHaveText('DocuBot');
    await expectNoA11yViolations(page);
  });
});
```

Rules:

- Import `test`/`expect` from `../fixtures`, not from `@playwright/test`, to get the DocuBot fixtures.
- One user journey per `test`. It runs in both `chromium-en` and `chromium-ar`; branch on
  `test.info().project.name` only when copy differs, and assert `dir="rtl"` on Arabic pages.
- Select by role, label or text (`getByRole`, `getByLabel`) — never by CSS classes.
- No `waitForTimeout`/sleeps: rely on web-first assertions (`await expect(locator)...`).
- Arrange state through the API (`api` fixture), not by clicking through other screens.
- Call `expectNoA11yViolations(page)` on every new screen; it fails on `serious`/`critical` axe
  findings and attaches the full axe output to the report.
- Tag a spec `@smoke` if it should also run on the mobile viewport (keep that set small).

## Fixtures (`apps/e2e/fixtures/index.ts`)

| Fixture             | Scope  | What it gives you                                                                                                                                                                     |
| ------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `api`               | test   | `ApiClient` over a Playwright request context with its own cookie jar (`health()`, `login()`, `request`).                                                                             |
| `seededWorkspace`   | worker | The seeded Smile Care data (owner email + password, workspace, bot, document names). Read-only.                                                                                       |
| `authenticatedPage` | test   | A `page` already logged in as the seeded owner: logs in via `POST /auth/login` and copies the cookies into the browser context — no UI login. Available once DOC-7 adds the endpoint. |

The seeded values live in `support/seed-data.ts` and mirror `apps/api/prisma/seed/demo-data.ts`; update
both together.

Specs share one seeded database and run in parallel, so a spec that **writes** data must create its own
(e.g. sign up a fresh user with a unique email) instead of mutating the seeded workspace.

## Page Object Models (`apps/e2e/pages/`)

- One file per screen, named `<screen>.page.ts`, exporting `class <Screen>Page`.
- Expose `Locator`s as readonly fields and user-level actions as methods (`goto()`, `uploadFile()`,
  `askQuestion()`); keep assertions in the specs.
- Locators use roles and accessible names, which work in both languages when the names come from the
  page's own i18n strings.
- Add the POM in the same issue that builds the screen.

## Debugging

- **UI mode:** `pnpm --filter @docubot/e2e exec playwright test --ui` — time-travel through each step,
  watch mode, pick projects.
- **Headed / step through:** add `--headed` or `--debug`.
- **Report:** `pnpm --filter @docubot/e2e exec playwright show-report` opens the last HTML report
  (`apps/e2e/playwright-report`).
- **Traces:** recorded on the first retry (CI retries twice), videos and screenshots kept on failure.
  Open one with `pnpm --filter @docubot/e2e exec playwright show-trace <path/to/trace.zip>`, or drop it
  on [trace.playwright.dev](https://trace.playwright.dev). To record locally, run with `--trace on`.
- **CI failures:** download the `playwright-report` artifact from the run's summary page, unzip it and
  run `show-report` on the folder; traces are embedded in the report.
