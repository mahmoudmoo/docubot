# Security

DocuBot is a multi-tenant app that stores customers' documents and lets anonymous visitors talk to a language
model that reads them, so security is part of the design, not a final step. The baseline every change must
meet is [Engineering Standards §10](ENGINEERING.md#10-security-baseline-applies-to-every-issue); this page
is the threat model behind it, the result of the DOC-25 review, and how to report a problem.

## Reporting a vulnerability

Please **do not open a public issue** for a security problem.

1. Use GitHub's private reporting: on the repository open **Security → Report a vulnerability**
   ([direct link](https://github.com/mahmoudmoo/docubot/security/advisories/new)).
2. Include what you found, the steps to reproduce it, and the impact you see. Do not include real personal data.
3. You can expect an acknowledgement within 3 working days and a fix or a clear plan within 30 days. Credit
   is given in the release notes if you want it.

In scope: the live demo and the code in this repository. Out of scope: denial of service by volume, social
engineering, and the third-party services we use (Vercel, Neon, Google). Please do not test with real
visitor data and do not send automated traffic to the live demo beyond what a normal visitor would.

## Threat model

Trust boundaries: the **owner** (authenticated, sees only their workspace), the **visitor** (anonymous, talks
to one bot from a customer's site) and the **document text** (controlled by whoever can upload, therefore
untrusted).

| Asset                 | Threat                                                      | Control                                                                                                                                                                                                                                                  | Test                                                                                                                                                                                 |
| --------------------- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Owner accounts        | Credential stuffing and brute force on login                | argon2id password hashes; auth routes limited to 5 requests/min per IP, counters in Postgres (shared by serverless instances) with hashed IPs                                                                                                            | `auth.int-spec.ts` "rate limits to 5 attempts per minute per IP"; `password-hasher.spec.ts`; `postgres-throttler.storage.spec.ts`                                                    |
| Sessions              | Token theft through XSS                                     | Access and refresh tokens only in `httpOnly`, `Secure` cookies; nothing in `localStorage`; refresh token `SameSite=Strict`, scoped to the auth path, stored hashed, rotated on use                                                                       | `auth-cookies.spec.ts`; `refresh-token.repository.spec.ts`; `auth.int-spec.ts`                                                                                                       |
| Sessions              | Stolen refresh token replayed                               | Reuse of a rotated token revokes every session of that user; logout revokes the token                                                                                                                                                                    | `auth.service.spec.ts`; `auth.int-spec.ts`                                                                                                                                           |
| Dashboard state       | CSRF                                                        | `SameSite` cookies plus an `Origin` / `Referer` allow-list on every state-changing request, failing closed                                                                                                                                               | `origin.guard.spec.ts`; `app.int-spec.ts`                                                                                                                                            |
| Tenant data           | One customer reading or changing another's data             | `workspaceId` always comes from the authenticated session, never the request; every repository query filters on it; another tenant's resource answers 404 (existence is not leaked)                                                                      | `chat.int-spec.ts` "never retrieves another workspace's documents"; `conversations.int-spec.ts` "hides another workspace conversations"; `bots.int-spec.ts`; `documents.int-spec.ts` |
| Tenant data           | Cross-tenant leakage in vector search                       | `VectorRepository.searchSimilar` takes the workspace id as a mandatory argument and always filters on it                                                                                                                                                 | `vector.repository.int-spec.ts`                                                                                                                                                      |
| Server                | Malicious or disguised uploads                              | Extension allow-list (PDF, DOCX, TXT, MD), declared MIME must fit, magic-byte / strict UTF-8 check, 10 MB per file, 20 files per upload, 20 documents per workspace; files are parsed to text and never stored or served                                 | `file-validator.spec.ts`; `documents.int-spec.ts`                                                                                                                                    |
| Public widget API     | Someone copies a bot key onto their own site                | `BotOriginGuard` checks the browser-set `Origin` against the bot's allowed domains; mismatch is 403 without CORS headers; CORS never `*`, never credentialed                                                                                             | `public.int-spec.ts`; `allowed-origin.spec.ts`; `widget-cors.spec.ts`                                                                                                                |
| Public widget API     | Reading another visitor's conversation                      | A conversation or message is accepted only for the same bot and the same random `visitorId`; otherwise 404                                                                                                                                               | `public.int-spec.ts`                                                                                                                                                                 |
| Public widget API     | Oversized or malformed input                                | Body capped at 8 KB (413 before parsing); question 1-1000 characters with control characters stripped; Zod on every route, unknown keys stripped                                                                                                         | `widget-cors.spec.ts`; `zod-validation.pipe.spec.ts`                                                                                                                                 |
| Language model        | Prompt injection through document text or the question      | Retrieved text only inside escaped `<document>` blocks (`</document>` cannot close one), declared inert data in the system prompt, the question escaped too, `[[NO_ANSWER]]` instead of guessing, 120-word and 400-token output cap                      | `prompt-builder.spec.ts`; `chat.int-spec.ts` "prompt injection" (the fake provider obeys injected text if a defense regresses)                                                       |
| Language model        | Hallucinated answers                                        | Similarity threshold: below it the model is not called and a fixed fallback is returned; citations on every answer                                                                                                                                       | `retrieval.spec.ts`; `fallback.spec.ts`; `chat.int-spec.ts`                                                                                                                          |
| Money and quotas      | A visitor or bot draining the AI budget                     | Per visitor 20 messages/min and 200/day, per bot 2000/day (`WIDGET_BOT_DAILY_LIMIT`), playground 30/min per user; blocked visitors do not consume the bot quota                                                                                          | `public.int-spec.ts`; `user-throttler.guard.spec.ts`                                                                                                                                 |
| Visitors' browsers    | Script injection through answers, document names or sources | Widget writes all network text with `textContent`; no `innerHTML`, `eval` or inline handlers; Shadow DOM isolation; the dashboard renders through React escaping                                                                                         | `apps/widget/src/widget.test.ts`; `widget.spec.ts` (E2E)                                                                                                                             |
| Browsers              | Clickjacking, MIME sniffing, referrer leaks                 | API: Helmet defaults (CSP, nosniff, frame options, HSTS). Web: `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, HSTS from Vercel                                                                              | Verified on the deployed sites with `curl -I` during the DOC-25 review                                                                                                               |
| Logs                  | Credentials or PII in log storage                           | pino redaction of emails, passwords, tokens, cookies and authorization headers; question and answer text are never logged; errors return a generic message plus a request id, never a stack trace                                                        | `redact.spec.ts`; `all-exceptions.filter.spec.ts`                                                                                                                                    |
| Secrets               | Keys committed to the repo or leaked in CI                  | `.env*` git-ignored except `.env.example` (placeholders only); gitleaks on every PR; production refuses the placeholder JWT secret and the fake AI provider at boot; the Gemini key is sent only in a header and never logged; CI uses no secrets on PRs | `security` CI job; `env.schema.spec.ts`                                                                                                                                              |
| Supply chain          | Vulnerable or malicious dependencies                        | Lockfile with `--frozen-lockfile`; `pnpm audit --audit-level=high` blocks merges; weekly Dependabot; CodeQL `security-extended` weekly and per PR                                                                                                        | `security` and `codeql` CI jobs                                                                                                                                                      |
| Scheduled drain route | Anyone triggering ingestion                                 | `GET /internal/ingestion/drain` requires `Authorization: Bearer $CRON_SECRET`; closed (401) when unset                                                                                                                                                   | `ingestion` controller specs                                                                                                                                                         |

## DOC-25 security review

A walk through every item of Standards §10 against the code, plus a check of the deployed sites.

**Fixed in this change**

- The web app sent no hardening headers (found by reading the production response headers). It now sets
  `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`
  and a restrictive `Permissions-Policy` on every route.

**OWASP ZAP baseline (local run)**

Passive baseline scan of a production build of the web app on localhost (`zap-baseline.py`, 59 rules passed,
0 failures). Findings: **Medium, CSP header not set** (accepted for now, first follow-up below: Next.js needs
nonces); Low: `Cross-Origin-Embedder-Policy` missing (not needed, the app embeds nothing cross-origin that requires
isolation), a cookie without `HttpOnly` (the `NEXT_LOCALE` language preference, which holds nothing sensitive and is
read by the client), and one `Application Error Disclosure` match that is the framework's own client error strings,
not a server stack trace (the API returns generic errors with a request id). Informational: URL parameters,
non-storable pages, authentication form detected. No finding is above Medium, and the Medium one is tracked. The
same scan runs against the deployed sites with the `ZAP baseline` workflow.

**Confirmed clean**

- `pnpm audit --audit-level=high`: no high or critical advisories (the CI gate).
- Moderate advisories (13) are all in development-only tooling (`@nestjs/cli`'s `glob`/`minimatch`,
  Testcontainers' `uuid`). None ships in a production bundle, so they are accepted and tracked;
  Dependabot raises the upgrade when the parents release fixes.
- No tokens in `localStorage`; cookie flags as designed; tenant scoping and 404-not-403 verified by integration tests.
- No secrets in the repository; `.env.example` holds placeholders only.

**Follow-ups (not blocking)**

- **Content-Security-Policy for the web app.** Next.js inlines bootstrap scripts, so a safe policy needs
  per-request nonces and a report-only rollout. Until then React escaping and the absence of `innerHTML` are
  the defense.
- **Scheduled OWASP ZAP baseline scan** is wired up as a manual / weekly workflow
  ([`zap.yml`](../.github/workflows/zap.yml), report-only). Run it from the Actions tab and triage any
  medium or higher alert; passive scanning sends ordinary GET requests only.
- **Per-account lockout / CAPTCHA** on login is not implemented; the per-IP limit is the control for now.
- **Two-factor authentication** is not offered.
- **Upload virus scanning:** files are only parsed to text and never stored or served, which removes the
  usual download vector, but they are not scanned.
