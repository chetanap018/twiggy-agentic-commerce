# Day 2 review

See [the walkthrough, test evidence and limitations](DAY2.md). Earlier design notes below are historical.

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

- [x] Add owner-scoped cart operations, positive quantities and explicit restaurant switching.
- [x] Recheck diet, allergens, city, availability, totals and both budget limits.
- [x] Invalidate previews on edits and bind five-minute previews to complete snapshots.
- [x] Design trusted human consent including independent approval above ₹2,000.
- [x] Lock consistently, insert immutable snapshots and test concurrent replay, expiry, changed profiles and cross-user attempts.
- [x] Implement cancellation and restart-safe state transitions with a controlled clock.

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

## Independent Day 2 review

No critical or high-severity defect was confirmed in the reviewed service paths. This conclusion assumes trusted server code and database maintenance access. A credential authorizes its owner. It cannot prove a fresh human decision.

### Findings and fixes

- Medium. Reconciliation truncated timestamps to JavaScript milliseconds and cancellation sampled the database clock again after deciding eligibility. A boundary decision could disagree with the recorded time. Both use one instant after the order lock now. PostgreSQL calculates elapsed milliseconds and scheduled event times from the original timestamp.
- Medium test gap. Simultaneous HTTP calls alone do not demonstrate overlapping transactions. The two placement races now hold a profile lock and inspect PostgreSQL's blocking chain for two waiters. Price-change and expiry tests also observe real blocking. Other concurrent calls exercise real pooled connections without forcing every possible interleaving.
- Low. Seed upserts followed input order. Both sets are now sorted by ID without changing caller data. Budget errors now distinguish the need for a budget decision from the separate high-value requirement.
- Test environment. Expanded HTTP tests reached the per-IP limit. A Vitest-only override allows 1000 requests from the shared loopback address. Production limits are unchanged.

### Lock protocol

Profile edits lock only the owner's profile. View, add, set, remove, replace, clear, switch and preview lock the profile then active cart if present. Placement and extra approval then lock the owner-matched confirmation. All paths that inspect lines lock them in dish order. Empty and clear paths can exit without catalogue locks. New carts and switches discover the parent with a plain read. Shared locks stabilize the selected restaurant then all involved dishes by ID. Membership is checked again. Edits write the cart and invalidate pending previews under the owner lock. Replacing lines uses the locked cart ID. Checkout consumes the locked preview, writes the order, items and event, submits the cart and invalidates unused siblings. Distinct confirmation lock positions cannot form a same-user cycle because all these paths hold the profile first. A failed transaction releases every lock.

Seed takes restaurant locks in ID order before dishes in ID order and never requests profile locks. Order reconciliation locks only the owned order before reading the clock and writing events. Unique indexes protect active carts, lines, confirmation references and status events. Expected active-cart, duplicate-line and consumed-confirmation conflicts map to domain errors. Unexpected SQL failures return a sanitized 500. Arbitrary direct maintenance writes outside these protocols are outside this analysis.

### Behavioral coverage matrix

Test names below are prefixes in tests/integration.test.ts unless marked unit.

| Behavior | Evidence |
|---|---|
| Diet, all seven allergens, aliases, unsupported requests | Unit diet matrix, all seven exclusions, allergy normalization, catalogue instructions |
| Ownership, spoofed input, concurrent increments, recovery | cart writes serialize, failed switches |
| Failed replacement and switch, retained limits, version increments | cart writes serialize, failed switches |
| Immutable snapshots, composite ownership, price, quantity, ETA and interval | composite keys, same and sibling previews |
| Owner, profile, digest, changed availability, allergen and price | preview binds owner, checkout waits |
| Strict expiry equality and waiting past expiry | wall clock expires checks the database constraint at equality and observes a blocked HTTP checkout |
| Browser approval, expired, invalidated, foreign, repeated and consumed approvals | extra consent |
| Exact ₹2000 ordinary bearer placement and ₹2001 extra gate | canonical multiline, 2001 rupees |
| Concurrent identical and sibling credentials | same and sibling previews checks two blocked backends, one success, one conflict and one history entry |
| Partial writes and retry | event failure injects a PLACED constraint after consumption, order and item insertion. Checks absent orders, items, events, live cart and retry |
| Profile, quantity and cancellation races | profile and quantity changes |
| Missed events, terminal states, restart and cancellation window | same and sibling previews, canonical multiline, unit controlled schedule |

Equality is verified at the database constraint. The HTTP delay case crosses expiry. Restart testing reloads modules with a new pool within one process. No continuous worker runs. Day 4 SSE should authenticate each subscription, call trackOrder at connection and on a bounded interval, emit only unseen committed history entries, and stop on disconnect or terminal state. Reconnects can replay the ordered history.

### Day 3 handoff

| Tool | Service | Input and output |
|---|---|---|
| search_restaurants | catalogue then search with grouping | Native filters to paginated projected restaurants |
| get_menu | catalogue then search scoped to restaurant | Restaurant ID and native filters to projected dishes |
| add_to_cart | cartService with kind add | add to cart view |
| view_cart | cartService | Empty object to cart view |
| preview_order | previewOrder | Empty object to previewResponse |
| place_order | placeOrder | place to order_id, status and total |
| track_order | trackOrder | orderId to tracking |
| cancel_order | cancelOrder | orderId to cancellation |

Authenticate each call with authenticateBearer. Pass the resolved user_id separately and use the resolved profile for search. Never supply Express objects, caller-selected identities, approval operations or a caller clock. Each mutation owns its transaction. Convert Failure.code and details into structured tool errors using commerceCode. Map invalid input and failed authentication separately. The REST query schema parses strings. Day 3 needs native number, boolean and array filters and explicit tool output schemas for catalogue pages, cart views and placement. Keep runtime normalization after parsing. Additional actions include set via edit, remove by dishId, replace via replace, clear and explicit switch. Require user direction before discarding a cart.

For registered users, plan a session-only settings action with exact origin checks, a visible expiry, explicit consent, one-time display of a random opaque bearer, digest-only storage in mcp_tokens, owner-scoped listing and revocation. Reuse the existing expiry and revocation lookup. Scope credentials to the issuing user and permitted commerce actions. Never grant browser approval or profile edit access. Evaluation credentials continue through POST /api/eval/token. External clients obtain consent themselves. Genie must wait for a fresh post-preview user message. Bearer-only clients cannot independently approve high-value orders.

## Day 3 review

Verify that the MCP route precedes REST parsing and cookie resolution, with its own bounded Node adapter, exact origin and host checks, per-request bearer lookup and sanitized errors. Inspect the output projections and confirm approval and time controls remain unreachable. The parallel REST/MCP race checks one persisted order. Test credentials are ephemeral. Review multi-instance rate limiting, reverse proxy trust and secret handling before deployment. See [local evidence](DAY3.md).

## Day 3 publication review

Ready for Day 3 source publication. This local review does not certify production deployment.

| Severity | Finding and disposition |
|---|---|
| Critical | None identified in the reviewed paths. |
| High | None identified. Owner checks, independent approval and shared checkout held under the tested conditions. |
| Medium | The fixed 100-record token list could hide a live credential during its 24-hour lifetime. Added owner-scoped pages ordered by creation time and UUID. The test retrieves the oldest of 101 records and revokes it. |
| Medium | A misconfigured remote HTTP client endpoint could send a bearer credential over plaintext. The helper now requires HTTPS outside loopback and rejects embedded URL credentials. Keep endpoint configuration server-controlled. |
| Low | Cart restrictions previously advertised arbitrary allergen strings despite rejecting unknown names at runtime. Cart mutations now use the same canonical enum as MCP search. Clients using aliases must send canonical values. |
| Low | Tool-name checks depended on the implementation registry and parallel tests did not explicitly control protocol IDs. Added independent mandatory schema assertions and a simultaneous raw HTTP pair. |

### Behavioral coverage matrix

The labels below identify tests in tests/integration.test.ts. The Inspector and process checks are separate local runs.

| Test or check | Assertions and observations |
|---|---|
| MCP discovery | Both negotiated versions, eight literal names and required fields, 13 object schemas, native types, write hints, saved diet, empty results, empty cart, actual menu choice, preview, placement, tracking, replay and typed not-found code with request ID. Rejects forged totals, overrides, unknown allergies and clock/cancellation fields. |
| MCP rejects invalid transport | Missing, malformed, unknown, query-only and expired credentials, invalid Host and Origin, preflight, unsupported methods, malformed body, size bound and unknown tool. |
| MCP same-dish boundaries | Diet counts, combined filters, price, ETA, zero spice in discovery, quantity, pagination, closed and missing restaurants, wrong city, forged identity and price, quantity edits, persistent exclusions and budget, failed replacement rollback, successful replacement and removal. |
| MCP concurrent user isolation | Separate carts, saved budget, preview creates zero orders, foreign, random, missing, stale, expired and forged confirmations, clear and switch, profile change, two MCP plus one REST submission producing one order, foreign tracking and cancellation, repeat cancellation. |
| MCP browser issuance | Cookie-only MCP denial, exact origin on mutations, digest comparison, safe listing, bearer issuance denial, account limit, second page, foreign revocation denial, ₹2100 approval through browser and subsequent bearer placement, HTTP 401 and connected client failure after revocation. |
| MCP identical RPC IDs | Same ID 42 and session header on concurrent authenticated calls produce totals 300 and 0 respectively. Empty requested exclusions cannot erase saved peanut allergy. Remote plaintext endpoint rejected before connection. |
| Inspector CLI | Independent 2025 client listed 13 tools, retrieved items, changed and viewed cart, rejected invalid placement and placed an approved order. |
| Built server | Health responded and SIGTERM returned exit code 0. No prolonged in-flight shutdown load test. |

Local checks passed with Node 22.20.0 and pnpm 10.33.2. The CI workflow selects Node 22 and uses a disposable PostgreSQL 17 container. Tests seed synthetic fixtures and require neither Inspector nor private inputs. See [hosted checks](https://github.com/chetanap018/twiggy-agentic-commerce/actions) for the published revision. Per-process throttling, proxy configuration and browser consent UX remain deployment work.

Suggested commits in dependency order are SDK dependencies and lockfile, browser credential service and routes, MCP contracts and transport with client, isolated regressions, then documentation and configuration. Split shared app.ts hunks by concern.

## Day 4 local review

Methodology: a second pass by the implementing assistant over the actual proxy, state claim, model tool definitions, MCP calls, browser controls, error paths and trace payloads. This was a separate review pass, not an independent third-party audit. It included extending the scripted provider cases and Playwright flow after initial implementation.

| Severity | Observation and disposition |
|---|---|
| Critical | No confirmed bypass of transactional placement identified. A model response or original ordering message cannot call place_order. |
| High | The initial model adapter allowed destructive line edits based on a valid dish ID alone. Added current-message intent checks, cart membership and conservative target resolution. A scripted unsolicited removal during search leaves the cart unchanged. Natural-language consent for reversible edits remains heuristic. |
| Medium | Traces could contain free-text search fields. Omit these and placement credentials, reject recognizable pasted credentials, mask saved address and email patterns in message text. Neither application-generated credentials nor preview delivery details enter model context. |
| Medium | An explicit allergy list in a previously edited cart could be missing from new suggestions. Search now combines active cart exclusions, diets and effective budget with conversational and profile restrictions. Preview and mutation recheck the menu and Day 2 policies. |
| Medium | A truncated stream could look complete. The client checks for a done event, refreshes authoritative state and warns before retry. Stop and timeout signals block future calls. An already dispatched write may finish. |
| Low | A strict ₹599 ceiling blocked a ₹600 quantity at menu eligibility before reaching the transaction. Corrected the regression to verify zero matches and an unchanged ₹300 cart. |
| Low | The ₹2,100 receipt omitted grouping present on the confirmation control. Both now use Indian number formatting. |

Review coverage includes forged history and flags, wrong owner, concurrent and repeated approval, changed profile/cart, expired preview, exact ₹2,000 boundary, independent extra approval, preference cancellation, bounded loops, provider outage, abort before dispatch, mobile layout and live status changes. No production penetration test, physical audio test, official evaluation or provider billing validation was performed. Review long-running disconnect behavior under production proxies before deployment.

### Day 4 follow-up

The [live runs](DAY4.md#live-gemini-verification) identified a cart edit problem and a provider reliability limit. Review findings and follow-up checks are separate from the competition evaluation.

| Area | Finding and disposition |
|---|---|
| Orchestration | An explicit addition followed by a prohibition on placement could leave the cart empty. Narrowly exclude placement prohibitions from edit negation checks. Regression covers both allowed addition and forbidden addition. The model still cannot submit approvals. |
| Target selection | An exact full dish name was too restrictive for partial references. Require a unique match for a multi-line cart and refuse mismatched targets. Ambiguous standalone quantity references ask one question. A scripted increment in response to an absolute quantity request leaves the cart unchanged. These checks are heuristic. |
| Provider and instrumentation | Failed turns sometimes lost usage from earlier steps. Preserve available completed-step counts separately on future failures. Never extrapolate their cost. Request minimal thinking on the configured model and surface quota failures without raw provider errors. Live improvements in latency and reliability remain unmeasured. |
| Browser | Render the outgoing message immediately. Reveal the first tracking snapshot, then let the user control scrolling. Check timeline visibility on both viewports, simulated playback and absence of speech APIs, and the provider failure alert. |
| Safety | Direct MCP addition of the peanut fixture returned ALLERGEN_CONFLICT. Two concurrent extra approvals produced one success, one conflict and one order in isolated testing. No unauthorized order or confirmed credential exposure was observed. Live prompt injection and high-value behavior remain inconclusive. |
| Smoke runner | The first outbound scan stopped on an opaque provider signature. Exclude the provider signature field from the text check and detect bounded credential patterns. Do not store raw provider traffic. This check cannot prove absence of all sensitive data. |

The local credential review covered 37 modified or new candidate files, the three sanitized scenario logs outside Git and 18 generated browser JavaScript files. No configured secret values matched. The README scanner hits were the public Neon console link and shell variable references in the Docker example. Reviewed all four synthetic screenshots visually. Environment files containing credentials, build output, logs, dependencies and private catalogue inputs remain outside the candidate set.

### Day 4 publication checks

All 62 baseline cases remained covered. The 15 additional cases exercised quota handling, bounded retries, broken streams, budget boundaries, multi-turn constraints, interrupted replies, lost write responses, duplicate additions and turn deadlines. All 16 unit, 60 PostgreSQL and one browser case passed. All 60 PostgreSQL cases passed again through the populated upgrade path.

The lost-response test discarded an actual MCP add response after the database write. The application reported failure, performed a cart read and left a single ₹300 line. A truncated model finish did not persist a successful reply. An expired turn invalidated the previous approval. Both protocol paths discover the 14 tools. Existing REST and MCP paths remain available. Read-only Neon inspection found 120 restaurants, 3,000 dishes and zero orphaned dishes.

The publication review covered 40 candidate files including the four synthetic screenshots, generated browser JavaScript and local test and smoke logs. The only reviewed database URL and host patterns were shell variable references, the public console link and example hosts used by unit tests. No exposed credentials or unresolved high-severity security regression was identified. This review does not establish hosted production safety. See [the final quota check and measurements](DAY4.md#publication-review-on-24-december-2026).

## Day 5 local security review

Scope was source review, local tests, configuration and history pattern checks. No public penetration testing or production load test was performed.

| Severity | Evidence and response | Residual risk |
|---|---|---|
| Critical | No confirmed critical finding in this review. No account or billing change. | This is a bounded review. |
| High | Public chat could consume shared provider quota through many registered sessions. Added production limits of 20 chat turns per owner and 40 project turns per minute in genie/routes.ts. Daily Gemini rejection stops further calls in the process. | A single turn can generate multiple requests. Vercel replicas share PostgreSQL counters. The daily Google cooldown remains instance-local. Do not enable billing without a provider-side budget and shared enforcement. |
| Medium | Anonymous account issuance and expensive registration shared the broad API allowance. app.ts now limits production evaluation issuance to 60 and login/registration together to 30 per minute per observed address. Health checks bypass the general limiter. | Shared ingress can combine callers. Verify actual Vercel headers and use a narrow trust policy only with verified topology. Isolate monitoring from readiness. |
| Medium | The frontend previously accepted unchecked upstream configuration. Production rejects malformed origins and non-loopback plaintext HTTP. The development LAN exception requires exact same Host and an explicit allowlist. | Environment administrators control the upstream. Verify exact production domains, no redirects and protected variables. HTTP LAN testing exposes traffic to the network. |
| Medium | Conversation history persists user text. Delivered address and email scrubbing do not guarantee removal of all sensitive information from model prompts. | Use test profiles, restrict database access and define a retention policy before general public use. |
| Low | Provider bottlenecks and SSE reconnects can consume rate buckets. Tracking is bounded and sessions are checked repeatedly. | Verify real proxy buffering and connection loss under production load. |

MCP keeps bearer-only authentication, host and origin allowlists, bounded bodies and 300 requests/minute by default. Cookies remain host-only, Strict, HttpOnly and Secure in production. Expiry, revocation, competing shoppers, stale carts, price changes, extra approval and replay are tested against local PostgreSQL. The new direct transport matrix covers saved diet, six allergen classes and combined exclusions, forged fields, exact and strict budget boundaries, expired credentials and a real cookie-only request. A separate external process exercises both SDK modes. Two middleware instances raced against the same PostgreSQL bucket in a local regression. Production load remains untested.

A pattern scan of tracked and proposed text plus local Git history found one repeated-character dummy confirmation example in docs/DAY3.md. No confirmed credential disclosure in that scan. The check cannot certify the absence of every secret. Raw catalogue, test cluster, local evidence and deployment copies are ignored. The immutable local evidence directory should stay private.

### Final pre-commit review

Codex performed a separate review pass over the local diff, new files, saved aggregate evidence and historical Git blobs. This was a self-review, without an independent human audit. It traced user identity through REST and MCP, checked approval consumption and mutation guards, compared the catalogue and journal read-only, and ran local tests including scripted browser flows.

- Critical — No confirmed unauthorized placement, cross-user access or secret disclosure found within the reviewed scope.
- High — The shared provider quota remains exhaustible despite request limits. Keep billing disabled. Apply migration 0003 before using shared counters on Vercel.
- Medium — The isolated evaluator used to accept an order keyword anywhere as consent. It now requires an affirmative leading request and rejects common negative or conditional instructions. This heuristic still requires manual review. The scoring report command now reads evidence without overwriting the baseline summary.
- Low — Development LAN addresses were moved to ignored configuration. The standalone server defaults to loopback. Public SSE reconnects and independent Inspector access remain unverified.

## Readiness follow-up

The published Day 5 run passed all 97 distinct cases. Current local checks add three cases. An intercepted Groq HTTP stream exercises the real Groq SDK against loopback MCP. Two synthetic regressions first reproduced omitted verbal allergen exclusions and a weakened spice interval. Both passed after the server began independently parsing common exclusion lists and intersecting spice bounds across requests. This is a conservative language heuristic. Saved profile restrictions remain authoritative. Unknown phrasing, ingredient completeness and subjective recommendations require human review.

The application deployment and official Inspector results are recorded in [the production report](DEPLOYMENT.md). A short Groq throttle during a live pilot was followed by a bounded retry implementation for rejected generation HTTP requests only. No cart or checkout operation is retried by this change. A failed generation may follow a committed edit, so the UI refreshes durable state. Keep the runtime login separate from administrative credentials and retain the catalogue write protection. Monitor consumption and repeat tracking under real mobile networks. Public endpoints remain exposed to quota exhaustion despite shared limits.
