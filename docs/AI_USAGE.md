# AI usage

## Day 1 implementation

Codex reviewed the competition brief and dataset documentation, inspected the supplied JSON files and consulted [Drizzle PostgreSQL setup](https://orm.drizzle.team/docs/get-started/postgresql-new) and [Next installation](https://nextjs.org/docs/app/getting-started/installation). It implemented the workspace, API, minimal web page, database schema, tests and documentation. Drizzle Kit generated migration files. Next generated its web AGENTS.md.

## Engineering review

Codex inspected the source, Git state and SQL, compared the local competition files with the supplied originals and checked documentation for Neon, node-postgres, ESLint and CSRF protection. It added ownership constraints, migration backfills, snapshot triggers, isolated synthetic tests, CI checks and profile location fixes. It also upgraded ESLint. A disposable PostgreSQL upgrade rehearsal verified existing rows and repeat seeding. Raw pg returned custom enum arrays as text. Drizzle decoded them and matched the source records.

## Neon setup and release verification

The user configured the Neon pooled connection and authorized the catalogue upload. Codex configured the direct endpoint privately, applied the migrations and seeded the two catalogue tables. It kept integration tests on a dedicated local PostgreSQL database.

For the authorized Day 1 release, Codex checked Git isolation and the public repository, reviewed the files for private content and ran lint, type checking, 8 unit tests, 17 integration tests and the production build. All local checks passed. A separate read-only Neon query matched the 15 application tables and confirmed 120 restaurants and 3,000 dishes without reseeding. No AI provider was integrated and no competition metrics were generated.

## Day 2

Codex inspected the Day 1 implementation, drafted the commerce services, contracts, migration, HTTP adapters, tests and documentation, then ran local checks. It verified the migration on isolated PostgreSQL before applying it to development Neon. The subsequent pre-commit review is recorded below. The application uses no AI model for these decisions. No MCP, conversation or competition evaluation was run.

### Independent pre-commit review

Codex reviewed the actual transactions, schema, tests and Git candidates. It aligned cancellation and simulator timestamps, sorted seed writes, enriched budget errors and strengthened PostgreSQL regression assertions. The initial expanded HTTP run hit the loopback rate limit. The final test-only configuration passed 12 unit and 29 integration cases on the local toolchain, with both fresh and upgrade database runs. Neon verification was read-only. No remote CI, MCP or agent tests ran.

## Day 3

Codex adapted the existing services to the official SDK, added browser credential routes and synthetic PostgreSQL tests, exercised the CLI and SDK over loopback, and drafted documentation. Test revisions corrected assumptions about restaurant conflicts, browser-only profile updates and the restarted test pool. No LLM participates in authorization or commerce.

### Day 3 publication review

Codex reviewed local source, SDK schemas and synthetic test behavior, added token pagination and client endpoint validation, aligned MCP allergen schemas, and expanded protocol and ownership regressions. Rechecked Inspector with temporary credentials and documented the future browser boundary. No deployment or publication occurred during that review.
