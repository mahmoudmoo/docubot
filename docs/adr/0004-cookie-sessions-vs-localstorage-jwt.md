# 0004. Cookie sessions instead of localStorage JWT

Status: Accepted

## Context

The dashboard needs a login session that survives reloads and cannot be stolen by an injected script. Any
token readable by JavaScript (such as one kept in `localStorage`) is exfiltrated by a single XSS bug.

## Decision

- A short-lived **access token** (JWT HS256, 15 min) and an opaque **refresh token** (7 days) travel only in
  **`httpOnly`, `Secure`, `SameSite`** cookies. No token is ever readable from JavaScript.
- The access cookie is `SameSite=Lax` and path `/`. The refresh cookie is **`SameSite=Strict`** and scoped to
  the auth path, so it is not sent on ordinary API calls.
- Refresh tokens are stored **hashed**, **rotated on every use** (a reused token is a theft signal and
  revokes every session of that user) and revoked on logout. Passwords use **argon2id**.
- CSRF defense in depth: `SameSite` plus an `Origin` allow-list check on every state-changing request
  (`OriginGuard`, fail closed when neither `Origin` nor `Referer` is present).
- Web and API are different sites in production (`*.vercel.app` is a public suffix), so the Next.js app
  **proxies `/api/*` to the API**. The browser only talks to the web origin and the cookies are first-party.
- A non-secret `session hint` cookie lets the Next.js middleware redirect logged-out users without
  decoding a token.

## Consequences

- XSS can still act as the user while the page is open, but cannot steal a long-lived credential.
- Every request through the proxy costs an extra hop; SSE needs buffering and compression disabled on the proxy.
- Native mobile or third-party API clients would need a different (header-based) flow later.
- Rotating `JWT_ACCESS_SECRET` is supported with `JWT_ACCESS_SECRET_PREVIOUS` (see [deploy.md](../deploy.md)).

## Alternatives considered

- **JWT in `localStorage` + `Authorization` header:** simple and cross-origin friendly, but readable by any
  script on the page.
- **Server-side sessions in a store:** revocation is easy, but costs a lookup on each request; short-lived
  JWTs with a rotating, hashed, revocable refresh token give most of the benefit.
