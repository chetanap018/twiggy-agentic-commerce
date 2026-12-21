# Project status

## Current development day

Day 1 of 5 is complete. The repository is [twiggy-agentic-commerce](https://github.com/chetanap018/twiggy-agentic-commerce) on `main`.

## Completed functionality

The pnpm workspace contains a minimal Next.js app, 13 Express routes, strict validation, registration and revocable sessions, profile management, isolated evaluation users and catalogue search. Two Drizzle migrations define the relational model and enforce ownership and snapshot constraints. The approved catalogue is stored in Neon development PostgreSQL.

## Pending functionality

Carts, previews, human confirmation, checkout, cancellation and simulation have schema support only. MCP, agent orchestration, conversational UI, evaluations and production deployment are future work.

## Tests executed

The Day 1 release checks ran on Node 22.20.0 with pnpm 10.33.2. Integration tests used a dedicated PostgreSQL 17.6 database with a fresh schema and synthetic fixtures. An earlier clean-copy rehearsal ran without private catalogue files. See [review evidence](docs/REVIEW.md).

## Test results

| Check | Result |
| --- | --- |
| Lint and strict type checks | Passed |
| Unit tests | 8 passed |
| PostgreSQL integration tests | 17 passed |
| Production build | Passed |
| Read-only Neon verification | All 15 application tables matched by name, 120 restaurants and 3,000 dishes |

No tests failed or were skipped in the final local run. Verification did not reseed Neon or change its schema. No competition evaluation was performed. Hosted results are available through [GitHub Actions](https://github.com/chetanap018/twiggy-agentic-commerce/actions).

## Important decisions

The API uses a pooled Neon endpoint. Maintenance uses a matching direct endpoint. Strict cookies and separate opaque bearer credentials resolve to a common owner. Search applies every dish constraint before grouping and pagination. Prices use whole rupees. Zero-spice dishes remain in the catalogue. Descriptions stay in storage. Database ownership checks complement future service-level consent checks.

## Known limitations

Every catalogue request loads the ordered join. The benchmark in the review guide used local PostgreSQL. Measure Neon latency under concurrent load before optimizing. Rate limits are per process and text addresses are not geocoded. Review manual SQL triggers and explicit schema references when changing migrations. Interrupted test runs may leave a test schema behind.

## Environmental blockers

No blocker remains for local Day 2 development. The official dataset is restricted and must be obtained separately to seed a new database. The optional Docker Compose setup was not exercised locally.

## Recommended next steps

Review the Day 2 checklist in [docs/REVIEW.md](docs/REVIEW.md) before implementing cart mutations and checkout. Keep test data separate from Neon development data.
