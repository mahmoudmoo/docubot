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
