# Architecture decision records

Short records of the decisions that shaped DocuBot: the context, what was chosen, what was given up. A
record is never rewritten when the decision changes; a new one supersedes it.

| #                                                   | Decision                                         | Status   |
| --------------------------------------------------- | ------------------------------------------------ | -------- |
| [0001](0001-monorepo-and-stack.md)                  | Monorepo and technology stack                    | Accepted |
| [0002](0002-pgvector-vs-external-vector-db.md)      | pgvector instead of an external vector database  | Accepted |
| [0003](0003-pg-boss-vs-redis-queue.md)              | pg-boss (Postgres) instead of a Redis queue      | Accepted |
| [0004](0004-cookie-sessions-vs-localstorage-jwt.md) | Cookie sessions instead of localStorage JWT      | Accepted |
| [0005](0005-shadow-dom-widget.md)                   | Shadow DOM widget in one framework-free file     | Accepted |
| [0006](0006-bundle-api-function-for-vercel.md)      | Bundle the API function instead of moving to ESM | Accepted |

Template: Status, Context, Decision, Consequences (good and bad), Alternatives considered.
