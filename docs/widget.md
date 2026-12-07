# Embeddable widget

The chat widget a business pastes into its own website (DOC-17). Source: `apps/widget` (framework-free
TypeScript, one IIFE file, ~7 KB gzipped); public API: `apps/api/src/public`.

## Install

```html
<script
  src="https://docubot-web.vercel.app/widget.js"
  data-bot="bot_XXXXXXXXXXXXXXXX"
  async
></script>
```

Paste it once, anywhere in the page (end of `<body>` is best). Pasting it twice mounts one widget.

1. Copy the ready-made snippet (with the bot key) from **Widget & install → Install code**, or from onboarding step 4. "Rotate key" there issues a new key; the old snippet stops working at once. The snippet's host is the origin the dashboard is served from, so no extra configuration is needed.
2. Add the site's hostname to the bot's **Allowed domains** (bot settings): `clinic.com`, and
   `www.clinic.com` if the site is also served there, or `*.clinic.com` for every subdomain. Without an
   allowed domain the widget does not render anywhere.

### Attributes

| Attribute   | Required | Meaning                                                                                                                                       |
| ----------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `data-bot`  | yes      | The bot's public key. Public, not a secret.                                                                                                   |
| `data-lang` | no       | `en` or `ar`: force the widget UI language. Default: the bot's language setting, or — when that is _auto_ — the page's `<html lang>`.         |
| `data-api`  | no       | Base URL of the API. Default: `<script origin>/api` (the web app proxies `/api/*` to the API). Useful only for self-hosting or a staging API. |

The answer language never depends on these: each answer follows the language of the visitor's question.

### Caching and versions

`/widget.js` is copied from `apps/widget/dist` into the web app at build time (`apps/web/scripts/copy-widget.mjs`),
together with the fonts (`/widget-fonts/*`, served with CORS) and `/widget-version.json` (`{ "version": "<hash>" }`).

- `widget.js?v=<hash>` — cached for a year (`immutable`); a new release has a new hash.
- `widget.js` without `v` — cached 5 minutes (+ stale-while-revalidate), so plain snippets update on their own.

## `window.DocuBot`

The only global the widget defines:

| Method            | Effect                                               |
| ----------------- | ---------------------------------------------------- |
| `DocuBot.open()`  | Opens the chat panel and focuses the question field. |
| `DocuBot.close()` | Closes the panel and returns focus to the bubble.    |

Both are no-ops until the widget has rendered (or if it never renders). Example:
`<button onclick="DocuBot.open()">Ask us</button>` — or, CSP-friendly, an `addEventListener` call.

## Behaviour

- **Bubble** (60 px, bot colour) at the bottom end corner: bottom-right on LTR pages, bottom-left on RTL pages
  (`<html dir="rtl">`). **Panel** 360×520, full screen below 480 px.
- Header (bot name, "Answers from <business>'s documents", close), welcome message, suggested questions (hidden
  after the first message), streamed answers, a sources line and 👍/👎 per answer, "Powered by DocuBot".
- Each message gets its own `dir` (Arabic → `rtl`), independent of the UI language.
- **Persistence:** the visitor id (random UUID) in `localStorage` under `docubot:<key>:visitor`; the current
  conversation id and transcript in `sessionStorage` (`docubot:<key>:conversation`, `:transcript`), so moving
  to another page of the site continues the conversation. A stored conversation the API no longer accepts is
  dropped and the question is resent as a new conversation.
- **Errors:** config fetch fails (unknown key, domain not allowed, API down) → nothing renders. A failure
  mid-answer → an error bubble with **Retry**. Too many messages (429) → a localized "please wait N seconds".
- **Accessibility:** the bubble is a `<button aria-expanded aria-controls>`, the panel a labelled
  `role="dialog"`; Esc closes; focus moves into the input on open and back to the bubble on close; completed
  answers are announced through an `aria-live="polite"` region (not every token). Motion is off under
  `prefers-reduced-motion`.

## Public API

All routes are under `/public/bots/:publicKey` on the API (through the web proxy: `/api/public/bots/...`).

| Method  | Path                            | Body                                      | Result                                                                                   |
| ------- | ------------------------------- | ----------------------------------------- | ---------------------------------------------------------------------------------------- |
| GET     | `/config`                       | —                                         | `{ name, businessName, welcomeMessage, color, suggestedQuestions, language }`            |
| POST    | `/chat`                         | `{ visitorId, conversationId?, message }` | SSE: `meta`, `token`…, `sources`, `done` \| `error` (same as the Playground, no `debug`) |
| PATCH   | `/messages/:messageId/feedback` | `{ visitorId, feedback: UP\|DOWN\|NONE }` | `{ messageId, feedback }`                                                                |
| POST    | `/conversations/:id/lead`       | `{ visitorId, email }`                    | `{ conversationId, saved: true }` (DOC-18; the email is not echoed back)                 |
| OPTIONS | each of the above               | —                                         | 204 preflight for allowed origins                                                        |

Errors use the standard envelope `{ error: { code, message, requestId } }`: 404 `NOT_FOUND` (unknown or rotated
key, or a conversation/message that is not the visitor's), 403 `ORIGIN_NOT_ALLOWED`, 400 validation, 413
`PAYLOAD_TOO_LARGE`, 409 `CONFLICT` (lead on an answered conversation, or the workspace's fallback mode is
`SAY_ONLY`), 429 `RATE_LIMITED` with `Retry-After`.

### Lead hand-off (DOC-18)

When an answer is a fallback and `done` carries `askEmail: true` (workspace `fallbackMode = ASK_EMAIL`), the
widget renders an inline email form under that message — labels in the language of the fallback message, the
input always `dir=ltr` — once per conversation. The email (trimmed, lower-cased, ≤ 254 chars) is stored on
`Conversation.leadEmail` and returned to the owner by `GET /conversations` and `GET /conversations/:id`; sending
again replaces it (idempotent). Limit: 5 per hour per visitor of a bot. `email`/`leadEmail` are redacted from logs.

`businessName` is the workspace name (falls back to the bot name); it is shown in the header and is already
public on the customer's own site. Nothing else about the workspace or owner is exposed (`WidgetConfigSchema`
is strict).

## Security model

| Threat                                                             | Defense                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Someone copies the public key onto their own site                  | `BotOriginGuard`: the browser-set `Origin` must match the bot's allowed domains (exact host, or `*.domain` for subdomains at any depth — not the apex; port ignored; http/https only). Missing or other origin → 403 with **no** CORS headers, so the page cannot read anything. Exception: browsers send no `Origin` on a **same-origin** GET (the widget on the web app's own host, i.e. the live demo); then the origin of the `Referer` counts, only when the browser marks the request `Sec-Fetch-Site: same-origin`. A page on another site always sends `Origin`, so this opens nothing to it. |
| CORS leaking cookie-authenticated data to customer sites           | The widget routes answer CORS themselves with the one checked origin — never `*` — and never `Access-Control-Allow-Credentials`; the widget sends `credentials: 'omit'`. The dashboard's credentialed CORS policy is skipped for `/public/*` only.                                                                                                                                                                                                                                                                                                                                                    |
| CSRF on these routes                                               | Not applicable: they read no cookies. The dashboard's CSRF `OriginGuard` is skipped for them (`@WidgetRoute()`) and replaced by the per-bot origin check.                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Reading or continuing another visitor's conversation               | A conversation id or message id is only accepted when it belongs to a `WIDGET` conversation of this bot started by the same `visitorId` (random UUID); otherwise 404, which does not reveal existence.                                                                                                                                                                                                                                                                                                                                                                                                |
| Draining the customer's AI budget                                  | Postgres-backed fixed windows (`RateLimitBucket`, shared by every serverless instance): 20 messages/min and 200/day per visitorId + IP, then `WIDGET_BOT_DAILY_LIMIT` (default 2000) per bot. Keys are SHA-256 hashes (no raw IP stored). A blocked visitor does not consume the bot quota. A bot can carry stricter overrides (`Bot.widgetVisitorPerMinute`, `Bot.widgetDailyLimit`; the daily one never exceeds `WIDGET_BOT_DAILY_LIMIT`): the public demo bot is seeded with 10/min per visitor and 500/day.                                                                                       |
| Oversized input                                                    | Body ≤ 8 KB (413 before Nest parses it), question ≤ 1 000 characters after normalisation.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| HTML/script injection through answers, names or sources            | The widget renders all network text with `textContent`; no `innerHTML`, no `eval`, no inline handlers.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Host page CSS breaking the widget, or widget CSS breaking the page | Everything renders inside a Shadow DOM under `<div id="docubot-root">`; styles are a constructable stylesheet adopted by the shadow root (a `<style>` inside it on older engines). Fonts are added with the FontFace API under DocuBot-only family names.                                                                                                                                                                                                                                                                                                                                             |

The shadow root is `open`: a `closed` root would not stop the host page's scripts (they share the realm and could
patch `attachShadow` first) but would hide the widget from accessibility checkers, translation and E2E tests.

CSP: a customer with a strict Content-Security-Policy needs `script-src` for the web origin, `connect-src` for
the web origin (API calls go through its `/api` proxy) and `font-src` for the web origin.
