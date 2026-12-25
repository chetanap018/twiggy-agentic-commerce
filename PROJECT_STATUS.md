# Project status

## Current development day

Day 5 is local and unpublished. Published Day 4 baseline is 3dad6ec. [Handoff](docs/DAY5.md) and [actual results](docs/EVALUATIONS.md). The repository is [twiggy-agentic-commerce](https://github.com/chetanap018/twiggy-agentic-commerce) on `main`.

## Completed functionality

The pnpm workspace contains a Next.js shopping app, Express REST routes and Streamable HTTP MCP, strict validation, registration and revocable sessions, profile management, isolated evaluation users and catalogue search. Four Drizzle migrations define the relational model and enforce ownership and snapshot constraints. The approved catalogue is stored in Neon development PostgreSQL.

## Pending functionality

The [Day 2 commerce services and REST API](docs/DAY2.md) are implemented. Browser extra approval is available through REST. Day 4 adds the browser UI, orchestration and conversation approvals. Gemini search and streaming worked. Genuine Gemini checkout succeeded on synthetic data. Official evaluation completed 1 of 40 with 5 attempted before daily quota exhaustion. Public deployment, external HTTPS tests and further genuine coverage are pending. Local regressions passed 97 distinct tests plus 77 upgrade reruns. The active model is Google gemini-3.6-flash. Groq is implemented without live evidence. Neon matches the first three migrations and still needs 0003 for shared rate limits.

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

[Day 3 report](docs/DAY3.md) covers the 13 tools, official SDK client and local Inspector run. All 12 unit and 35 PostgreSQL tests passed locally, including a separate upgrade run. No migration or reseed. See the Day 4 notes for trusted orchestration. See [GitHub Actions](https://github.com/chetanap018/twiggy-agentic-commerce/actions) for hosted results by commit.

## Day 4 local verification

[Day 4](docs/DAY4.md) adds the authenticated application, MCP-backed orchestration, browser consent, preference memory and SSE. The local suite passed 77 distinct cases including 16 unit, 60 PostgreSQL and one Playwright case covering desktop and mobile. The upgrade rerun passed the same 60. A read-only development query confirmed 120 restaurants and 3,000 dishes. No migration. The configured gemini-3.6-flash returned streamed text, usage and a structured search through MCP. Interruptions, HTTP 503 and daily HTTP 429 prevented full live verification. The [publication check](docs/DAY4.md#publication-review-on-24-december-2026) stopped after one daily quota response. Prioritize genuine checkout, Hinglish, stale preview rejection, impossible constraints and multi-turn changes when quota returns. Voice controls were browser tested. Physical audio and live Hinglish remain unverified. This milestone makes no claim of complete competition verification.

## Vercel preparation

Two project configurations and migration 0003 are local. See docs/DEPLOYMENT.md. Account access, free capacity, deployment and live verification remain open.
