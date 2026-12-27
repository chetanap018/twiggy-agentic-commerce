# Project status

## December 27 local candidate

The [local verification report](docs/OPTIMIZATION.md) records 113 tests, including all 100 baseline tests. The [separate 120B evaluation](docs/EVALUATIONS.md#deadline-comparison) passed 28/40, with one approved simulated checkout and no observed constraint violations. Mean latency increased. Genuine mixed-language cart editing remains unreliable. Production and hosted CI evidence below refer to the earlier release.

## Published baseline

[Live application](https://twiggy-genie-web-ten.vercel.app) · [API health](https://twiggy-genie-api-black.vercel.app/api/health) · [Streamable HTTP MCP](https://twiggy-genie-api-black.vercel.app/mcp)

The Day 5 baseline is 9f7f06e. All 97 distinct tests passed on [Day 5 hosted CI](https://github.com/chetanap018/twiggy-agentic-commerce/actions/runs/51787549208). The original 22 commits remain intact. The production deployment preceded the readiness commits. See [main CI runs](https://github.com/chetanap018/twiggy-agentic-commerce/actions/workflows/ci.yml?query=branch%3Amain) for current results. See [rubric and gaps](docs/READINESS.md), [evaluation report](docs/EVALUATIONS.md) and [actual production checks](docs/DEPLOYMENT.md). The production model is Groq openai/gpt-oss-120b. Local defaults remain Google gemini-3.6-flash. Development remains on migrations 0000–0002. The clean production database has all four migrations.

Local regressions passed 19 unit, 80 integration and one Playwright test. All 80 passed again on the upgrade path. The primary Groq run met the 25-case threshold with 32 genuine completions. Five further completions were deterministic. Overall task success was 23/40. A separate Groq 20B recovery run completed the three interrupted cases and passed one. Across both Groq runs, 35 distinct cases had real model completions and five were deterministic. Recovery results do not change the primary score. The main weakness is order progression from open-ended requests. Do not infer an official Groq checkout from the separate hosted browser demonstration.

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
