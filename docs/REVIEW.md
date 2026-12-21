# Day 1 review

## File map and review sequence

1. Start with README and ARCHITECTURE for setup, contracts, flows and diagrams. Read docs/decisions/001-foundation.md for trade-offs.
2. packages/contracts/index.ts defines city references, input schemas and alias normalization.
3. packages/db/schema.ts declares tables and indexes. Compare migrations/0000_right_redwing.sql and its meta snapshots. client.ts creates the pool. run.ts selects migrations or seeding. data.ts validates files, validate.ts prints findings and seed.ts upserts both tables atomically.
4. packages/db/auth.ts handles account transactions, credential lookup, revocation and versioned updates. catalogue.ts selects public fields.
5. apps/server/src/search.ts holds pure rules. app.ts handles HTTP validation, cookies, request IDs and errors. server.ts starts listening.
6. tests/unit.test.ts exercises rules and configuration. tests/integration.test.ts checks actual HTTP and database behavior. Review apps/web/app/layout.tsx and page.tsx last.
7. Check pnpm-lock.yaml, root scripts, Compose and CI before committing. Keep .env and data/raw out of Git.

Suggested reviewable commits if they match your review workflow

- Establish strict pnpm workspace, CI, local PostgreSQL and minimal web app
- Validate catalogue and migrate and seed the relational model
- Implement session and evaluation identities, profile updates and catalogue filters with tests
- Document setup, boundaries, test evidence and Day 2 handoff

## Ten walkthrough questions

1. **Why preserve dataset IDs?** External clients refer to R001 and D0001. Replacing these would break references. Internal objects use UUIDs.
2. **Why hash passwords and tokens differently?** Human passwords need expensive Argon2id. Random 256-bit credentials already have high entropy, so a fast digest supports indexed lookup.
3. **How does logout work?** The server marks the digest revoked and clears the cookie. Replaying the old cookie then fails.
4. **How do we isolate evaluators?** Every valid request inserts a new passwordless account, profile and token together. A failed transaction leaves no partial identity.
5. **Can a query broaden a diet?** Both diet checks must pass. A nonveg query still returns only veg dishes to a vegetarian. All excluded allergens are combined.
6. **Why filter before grouping?** A cheap meat dish and expensive veg dish cannot jointly satisfy a cheap veg request. A single row must qualify.
7. **How is ETA reproducible?** At 5 km, travel is 12 minutes. A 10-minute dish arrives in an estimated 22 minutes. The model ignores road layout.
8. **Why is seeding repeatable?** Primary-key conflicts update catalogue columns inside one transaction. The seed never truncates tables or rewrites user records.
9. **Can injected text grant authority?** Descriptions stay in storage and are omitted from responses. Other strings remain untrusted. Permission checks depend on server identity and validated data.
10. **Does the unique confirmation constraint prove consent?** It only limits reuse. Future checkout must separately verify human approval, expiry, owner, current versions, contents and safety under locks.

## Day 2 checklist

- [ ] Add owner-scoped cart operations, positive quantities and explicit restaurant switching.
- [ ] Recheck diet, allergens, city, availability, totals and both budget limits.
- [ ] Invalidate previews on edits and bind five-minute previews to complete snapshots.
- [ ] Design trusted human consent including independent approval above ₹2,000.
- [ ] Lock consistently, insert immutable snapshots and test concurrent replay, expiry, changed profiles and cross-user attempts.
- [ ] Implement cancellation and restart-safe state transitions with a controlled clock.

## Hardening review

Review packages/db/config.ts, tests/database.ts and the GitHub workflow first. The old guard compared URLs as strings and allowed arbitrary database names ending in _test. The replacement checks a reserved database and role, rejects ambiguous overrides, validates PostgreSQL identity, creates a unique schema and sets the pool search path before importing the app. It removes only the schema it created. CI starts PostgreSQL 17 with an ephemeral password. Never designate a shared database as twiggy_test.

Compare packages/db/schema.ts with 0001_ownership.sql. The baseline migration was preserved. Generated foreign keys needed reordering and existing rows needed backfills. A disposable baseline populated with a cart, preview, order and both kinds of item upgraded successfully. The migration and seed were repeated. The raw pg driver returned enum arrays as strings. Comparing every field through Drizzle, which decodes these arrays, produced zero differences.

### Schema audit

| Tables | Enforced today | Future service checks |
|---|---|---|
| users, user_profiles | Account shape, unique email, one profile per user, city, diet, budget, version, coordinate bounds | Require complete delivery details and check live version |
| sessions, mcp_tokens | Separate tables, unique digests, owner indexes, database-clock expiry and revocation checks | Rotation, cleanup and bearer-only MCP adapter |
| restaurants, dishes | Original IDs, FK, positive prices and prep, rating, location, spice and price band checks | Re-read availability and authoritative prices under locks |
| carts, cart_items | One active cart per owner, one line per dish, positive quantity, same restaurant | Lock/version each mutation and invalidate previews |
| order_confirmations, orders | Unique digest and order per confirmation, matching owner, restaurant and total, time and version checks, immutable preview fields | Fresh approval, current version and expiration checks, atomic consumption and cancellation |
| order_items, order_status_events | Positive price and quantity, restaurant binding, immutable existing lines, unique event per status | Complete snapshot insertion, legal transitions and terminal states |
| conversations, messages, user_preferences | Parent ownership, indexed history, one preference record per owner | Scope every read and write and redact tool event payloads |

### Evidence and scenario coverage

Eight unit cases cover pricing, distance, parallel preparation, diet combinations, seven allergen categories, normalization, unknown inputs, TLS, migration routing and unsafe test targets. Seventeen integration cases cover credential separation, password hashing, revocation, exact expiry, all evaluation cities and diets, equivalent requests, invalid input, owner isolation, location changes, CORS, request size, log allowlisting, repeat seeding, hostile descriptions, same-dish filters, inclusive boundaries, pagination, cross-owner database constraints, immutable snapshots, event duplication and row locks. No mocks substitute for PostgreSQL or HTTP. The log test captures console output. The official validation command separately checks counts, references and outliers.

Local benchmark on Node 22.20.0 and PostgreSQL 17.6 used five warmups then 50 sequential samples with the full seeded catalogue. Each sample timed a separate ordered Drizzle join, pure filtering of those rows and an independent loopback HTTP request including JSON decoding. The filter used Bengaluru, veg, peanut exclusion, ₹350 maximum, 60 minutes and open restaurants.

| Measurement | p50 | p95 |
|---|---:|---:|
| Join and decode | 11.20 ms | 12.58 ms |
| Pure policy | 0.23 ms | 0.39 ms |
| HTTP search | 11.40 ms | 12.59 ms |

These are independent measurements. Keep the simple policy implementation for this local workload. Measure Neon transfer and concurrent traffic before pushing predicates into SQL. Start with city and exact IDs if the transfer dominates. Preserve the same-dish and post-filter pagination tests.

### Five additional walkthrough questions

1. **Why is a URL suffix insufficient?** Two URLs with different options can select the same database. We validate parsed targets and server identity before writing.
2. **Why repeat restaurant IDs on items?** Each composite foreign key can then check the same restaurant against both the dish and parent row.
3. **How does a city update avoid stale coordinates?** A locked read compares the previous location and chooses either the newly supplied pair or the new city reference.
4. **How does CI test prompt injection?** An original fixture stores hostile instructions. HTTP assertions check that the text never leaves the catalogue and that the authenticated profile stays unchanged.
5. **What must still be proved at checkout?** A preview may already be expired or stale even when all foreign keys match. Lock the relevant rows, revalidate permissions, versions, contents and approval, and atomically consume the preview.

The final repeat measured 11.14/13.71 ms for join and decode, 0.25/0.42 ms for policy and 11.50/12.33 ms for HTTP (p50/p95). The production build also served the Next page, health and seeded search successfully. Missing, malformed and unreachable database settings exited with a sanitized diagnostic. The migration rehearsal used a separate disposable cluster, leaving the persistent development schema unchanged.
