# Project status

## Current development day

Day 3 of 5 is complete. The repository is [twiggy-agentic-commerce](https://github.com/chetanap018/twiggy-agentic-commerce) on `main`.

## Completed functionality

The pnpm workspace contains a minimal Next.js app, 30 REST routes and Streamable HTTP MCP, strict validation, registration and revocable sessions, profile management, isolated evaluation users and catalogue search. Three Drizzle migrations define the relational model and enforce ownership and snapshot constraints. The approved catalogue is stored in Neon development PostgreSQL.

## Pending functionality

The [Day 2 commerce services and REST API](docs/DAY2.md) are implemented. Browser extra approval is available through REST. Conversation approval is pending. Agent orchestration, conversational UI, evaluations and production deployment are future work.

## Day 2 verification

Frozen install, private dataset validation, lint, strict types, 12 unit tests, 29 isolated HTTP/PostgreSQL tests and production build passed. The same 29 passed with TEST_UPGRADE=1. Migration 0002 applied to development Neon. Readback found 120 restaurants, 3000 dishes, the timing trigger and zero carts and orders. No reseeding. See [review](docs/DAY2.md).

## Day 1 archive

The Day 1 release checks ran on Node 22.20.0 with pnpm 10.33.2. Integration tests used a dedicated PostgreSQL 17.6 database with a fresh schema and synthetic fixtures. An earlier clean-copy rehearsal ran without private catalogue files. See [review evidence](docs/REVIEW.md).

### Day 1 test results

| Check | Result |
| --- | --- |
| Lint and strict type checks | Passed |
| Unit tests | 8 passed |
| PostgreSQL integration tests | 17 passed |
| Production build | Passed |
| Read-only Neon verification | All 15 application tables matched by name, 120 restaurants and 3,000 dishes |

No tests failed or were skipped in the final local run. Verification did not reseed Neon or change its schema. No competition evaluation was performed. Hosted results are available through [GitHub Actions](https://github.com/chetanap018/twiggy-agentic-commerce/actions).

### Day 1 decisions

The API uses a pooled Neon endpoint. Maintenance uses a matching direct endpoint. Strict cookies and separate opaque bearer credentials resolve to a common owner. Search applies every dish constraint before grouping and pagination. Prices use whole rupees. Zero-spice dishes remain in the catalogue. Descriptions stay in storage. Database ownership checks complement future service-level consent checks.

## Known limitations

Every catalogue request loads the ordered join. The benchmark in the review guide used local PostgreSQL. Measure Neon latency under concurrent load before optimizing. Rate limits are per process and text addresses are not geocoded. Review manual SQL triggers and explicit schema references when changing migrations. Interrupted test runs may leave a test schema behind.

## Environmental blockers

The official dataset is restricted and must be obtained separately to seed a new database. The optional Docker Compose setup was not exercised locally.

The [independent review](docs/REVIEW.md#independent-day-2-review) records the final lock audit, coverage matrix and Day 3 handoff. Day 2 verification passed 12 unit and 29 integration cases. The read-only Neon check confirmed three migrations and the enabled timing trigger.

## Day 3 verification

[Day 3 report](docs/DAY3.md) covers the 13 tools, official SDK client and local Inspector run. All 12 unit and 35 PostgreSQL tests passed locally, including a separate upgrade run. No migration or reseed. Next is trusted Genie orchestration. See [GitHub Actions](https://github.com/chetanap018/twiggy-agentic-commerce/actions) for hosted results by commit.
