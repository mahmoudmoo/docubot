# 0005. Shadow DOM widget in one framework-free file

Status: Accepted

## Context

The widget runs on pages DocuBot does not control: unknown CSS resets, global styles, other scripts, strict
Content-Security-Policies, slow phones. It must not break the host page, the host page must not break it, and
it must load fast enough not to hurt the customer's Lighthouse score.

## Decision

- Plain **TypeScript, no framework**, bundled by Vite into **one IIFE file** (about 7 KB gzipped) served at
  `/widget.js`. Installing it is one `<script data-bot="...">` tag.
- Everything renders inside a **Shadow DOM** (`<div id="docubot-root">`). Styles are a constructable
  stylesheet adopted by the shadow root; fonts load through the FontFace API under DocuBot-only family names.
  The shadow root is `open`: a closed root would not stop host scripts, but would hide the widget from
  accessibility tools and E2E tests.
- All network text is written with `textContent`; no `innerHTML`, `eval` or inline handlers (XSS-safe by
  construction).
- The only global is `window.DocuBot.open()/close()`.
- The widget is a script, not an `<iframe>`, so it can inherit the page language and direction (RTL), keep
  focus management inside the host page, and stay small.

## Consequences

- Style isolation in both directions, a tiny payload, and no framework version clashes.
- Hand-written DOM code is more verbose than JSX; covered by Vitest component tests.
- A host page that sets a strict CSP must allow the web origin for `script-src`, `connect-src` and `font-src`
  ([widget.md](../widget.md)).
- A script can be inspected by the host page (same JavaScript realm). That is acceptable because the widget
  holds no secret: the bot key is public and the API checks the page's `Origin` against the bot's allowed domains.

## Alternatives considered

- **`<iframe>`:** strongest isolation, but awkward sizing, RTL and focus handling, an extra document to load.
- **React/Preact widget:** nicer authoring, a 10 to 40 KB larger payload for a two-screen UI.
- **Web Components library (Lit):** reasonable, but adds a dependency for little gain at this size.
