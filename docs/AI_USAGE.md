# AI usage

## Day 1 implementation

Codex reviewed the competition brief and dataset documentation, inspected the supplied JSON files and consulted [Drizzle PostgreSQL setup](https://orm.drizzle.team/docs/get-started/postgresql-new) and [Next installation](https://nextjs.org/docs/app/getting-started/installation). It implemented the workspace, API, minimal web page, database schema, tests and documentation. Drizzle Kit generated migration files. Next generated its web AGENTS.md.

## Engineering review

Codex inspected the source, Git state and SQL, compared the local competition files with the supplied originals and checked documentation for Neon, node-postgres, ESLint and CSRF protection. It added ownership constraints, migration backfills, snapshot triggers, isolated synthetic tests, CI checks and profile location fixes. It also upgraded ESLint. A disposable PostgreSQL upgrade rehearsal verified existing rows and repeat seeding. Raw pg returned custom enum arrays as text. Drizzle decoded them and matched the source records.

## Neon setup and release verification

The user configured the Neon pooled connection and authorized the catalogue upload. Codex configured the direct endpoint privately, applied the migrations and seeded the two catalogue tables. It kept integration tests on a dedicated local PostgreSQL database.

For the authorized Day 1 release, Codex checked Git isolation and the public repository, reviewed the files for private content and ran lint, type checking, 8 unit tests, 17 integration tests and the production build. All local checks passed. A separate read-only Neon query matched the 15 application tables and confirmed 120 restaurants and 3,000 dishes without reseeding. No AI provider was integrated and no competition metrics were generated.
