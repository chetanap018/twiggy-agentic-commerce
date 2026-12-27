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

## Day 4 local work

Codex used the frontend-design skill, inspected installed Next.js and AI SDK interfaces and checked Google model and pricing documentation. Codex wrote the orchestration, UI, proxy, instrumentation, tests and documentation, then performed a separate self-review. The tests inject an AI SDK MockLanguageModelV4 provider stream. Model decisions in these runs are scripted. The actual AI SDK tool executor calls the loopback MCP server and disposable PostgreSQL. Browser tests use Chrome via Playwright. The automated suite ran without a real model. The browser test substituted playback functions after capability detection and simulated unavailable APIs in the mobile context.

In a separate opt-in run, Codex used the privately configured Google gemini-3.6-flash through the installed adapter with synthetic dishes and accounts. Genuine streaming, structured search and token metadata were observed. Several subsequent calls failed or timed out. The runner stopped on the daily quota response. See [requests, measured results and pricing assumptions](DAY4.md#live-gemini-verification). No alternate model, official evaluation, billing change or deployment. Codex also revised the edit guards, error reporting, usage recording, tracking and optional speech controls.

## Day 4 publication review

Codex checked the installed SDK interfaces, [Google quota rules](https://aistudio.google.com/docs/rate-limits) and [provider fetch configuration](https://ai-sdk.dev/providers/ai-sdk-providers/google). It added bounded HTTP 503 handling, daily quota suppression, timing measurements, budget enforcement, regression tests and CI coverage. The publication check made one real request with synthetic data. Daily HTTP 429 prevented additional live testing. The 77 passing automated cases are independent of Gemini service availability.

## Day 5 local assistance

Codex read the supplied milestone brief and local project, inspected authorized data structure and catalogue feasibility, checked published HEAD and consulted provider and deployment documentation. It wrote the evaluator, instrumentation, deterministic edit and preview changes, regression tests, rate limits, staging and verification scripts, walkthrough, documentation and readiness draft. It also assisted earlier local LAN and sign-in UI edits. The developer confirmed free quota only. Codex ran a genuine Gemini synthetic checkout before and after changes, attempted supplied cases in order, stopped on daily quota, checked the development catalogue read-only and exercised local protocol and browser tests. That initial implementation phase ended before the authorized local commit review. No paid plan, external fallback, public deployment, push, authorship declaration or submission followed. The user must review generated code and explain the design and limitations personally.

## Vercel preparation

Codex reviewed official Express, monorepo, duration and Hobby documentation, prepared two local upload trees, added shared rate counters and a Groq adapter, and ran local checks. No public deployment or live provider result was established.

Codex also performed the final self-review, tightened evaluation consent, added shared-counter and consent regressions, removed machine-specific defaults, corrected documentation and prepared local Git commits with explicit authorization. Hosted CI has not run on those changes.

## Final readiness work

Codex adapted the local evaluator for Groq, tested the SDK with simulated streaming responses and real loopback MCP, ran genuine evaluations on the user-confirmed free projects, and measured usage. It reproduced model-omitted allergen exclusions and weakened spice bounds using synthetic examples, then updated the constraint handling and regression suite. Codex also prepared and deployed sanitized local source to the authorized Vercel Hobby projects, created a separate Neon database and restricted runtime login, and checked the hosted site using fresh automated Chrome contexts and the official Inspector CLI. The browser and Inspector tests used simulated orders and test consent. They are distinct from the supplied evaluation cases. The operator authenticated Vercel and confirmed free provider and Neon plans. The latest primary run attempted all 40 supplied cases, including five deterministic clarifications and three interrupted attempts. Three interrupted cases were retried separately on Groq 20B. The original score was retained. Codex drafted the readiness matrix, demonstration and submission materials. The human entrant must review the code, evidence and disclosure, explain the implementation personally and decide whether to submit. The operator authorized GitHub publication and CI verification. Codex reviewed the candidate files and Git history for credentials and checked the primary and recovery scores against saved records.

## Reviewer documentation and final checks

Codex reorganized the README, extracted the brand from the registration screenshot and used Playwright with synthetic fixtures and scripted replies for the other showcase images. Codex also checked public registration, sign-in in a fresh browser context, menu browsing, evaluation token issuance and authenticated MCP discovery and search. These checks did not place an order or contribute to the evaluation score.

### December 27 candidate

Codex analyzed sanitized traces, changed Genie selection and edit checks, added synthetic MCP and browser coverage and ran an unchanged 40-case evaluator on the confirmed free Groq project. The reported 28/40 belongs to the local candidate. Separate mixed-language probes exposed missing edits and overconfident allergen wording. The browser checks used simulated speech events. See [verification limits](OPTIMIZATION.md).
