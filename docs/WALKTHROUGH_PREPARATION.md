# Twiggy Genie · India AI Open 2026 Round 2

Study snapshot of 27 December 2026, HEAD `56f3eac` plus local edits including untracked `selection.ts`. Line numbers refer to that working tree. [Architecture](../ARCHITECTURE.md) and [README](../README.md) span several milestones. [Deployment](DEPLOYMENT.md) describes historical hosted checks. The local candidate has no established production release. All ordering is simulated.

For one attempt, rehearse section 3 aloud, draw the transaction in section 5 from memory, then defend the denominators in section 6. In each answer give a claim, point to one implementation detail, explain a failure it prevents and state the remaining limit.

## 1. Project overview

The hard part of “order dinner” is preserving what the shopper meant across uncertain language, changing inventory and a consequential write. A shopper can delegate discovery, edit a cart and review delivery details. A programmatic evaluator can exercise commerce directly without using the chat UI. Both need the same prices, ownership checks and checkout invariants.

### 30 seconds

“Twiggy Genie turns food requests into reviewable simulated orders. A Next.js shopper talks to Express, where a model can search and propose edits through MCP. PostgreSQL holds the authoritative cart. Before checkout the server prices the whole cart and issues a temporary preview. A separate shopper action triggers a locked recheck. That separation matters because a fluent recommendation can still be unsafe, stale or simply wrong.”

### 90 seconds

“Imagine asking for spicy vegetarian food under ₹300 with no peanuts. A restaurant might have one cheap meat dish and one expensive vegetarian dish. Matching the restaurant on separate facts gives a misleading answer. Twiggy checks all constraints on the same dish and later checks the entire basket.

There are two entry points. The browser uses a same-origin Next.js proxy and a session. External MCP clients use bearer credentials. Express resolves the owner and both paths use shared commerce services. Genie itself is an MCP client, so the chat path exercises the same contract.

The model helps interpret language and choose tools. Server code also extracts common restrictions and checks menu facts. The local candidate can rank a shortlist for a narrow delegated request. The shopper still sees a preview before placement. A confirmation expires after five minutes. The server locks the cart, compares the snapshot again and writes the order and first event together.

The original Groq assessment passed 23 of 40 attempts and placed zero orders. That exposed a gap between discovering options and reaching checkout. I’d demonstrate that gap with the trace and explain how the candidate improves one path while preserving consent.”

### Two minutes

“Twiggy Genie addresses a trust problem in agentic commerce. A useful assistant should handle everyday wording, follow-up edits and preferences, yet an inaccurate tool argument must never become authority to spend. The product includes chat, manual browsing, a review card and a simulated order timeline. External clients can use the same capabilities through authenticated MCP.

The Next.js app streams a turn from Express. A conversation claim prevents two tabs from saving conflicting turns. For that turn, trusted code creates a short-lived owner credential and connects through the official MCP SDK. The model sees a limited tool set. The commerce layer reads catalogue facts and applies the saved profile alongside requested constraints. For example, under ₹300 becomes a ceiling of ₹299 in whole rupees. Two eligible dishes can still exceed that ceiling together.

A preview captures the current lines, delivery details, total and versions. Genie keeps the actual credential encrypted and sends a handle to the browser. Confirmation above ₹2,000 involves another deliberate action. Placement rechecks the locked state and expiry, consumes the preview, writes immutable lines and a status event and submits the cart in one transaction. Tracking reads advance the simulation using persisted timing.

To judge this, separate automated safety checks from model performance. The initial full Groq run passed 57.5 percent, including deterministic answers. It placed no orders. A separate local candidate reached one confirmed order and passed 28 of 40 attempts. One earlier pass regressed. The design change helps a narrow kind of delegation, but the sample cannot establish a causal improvement. I’d next inspect missing previews and test paraphrases while keeping approval outside inference.”

## 2. Codebase walkthrough

Paths below start at the repository root. In the tables **S** expands to `apps/server/src/`, **W** to `apps/web/app/` and **D** to `packages/db/`. Read each row left to right as an input, a dependency and an observable result. Use the last column as a code navigation drill.

| File and anchor | Responsibility and design choice | Interview probe |
|---|---|---|
| `W/page.tsx` 70, 158, 211, 524–565, 778 | Tracking consumes EventSource. refresh loads server state. run sends Action and parses streamed events. Pending stage drives buttons. Voice edits a draft. | Which evidence changes the timeline? |
| `W/controls.tsx` 6, 79, 268 and `W/speech.tsx` 5 | api wraps HTTP for Account and Keys. usePlayback controls browser synthesis per thread. Separate speech from purchases. | What happens without speech support? |
| `W/api/[...path]/route.ts` 4–10 onward | proxy maps allowed methods and paths to a configured origin, forwards session and response streams. Direct checkout routes excluded. | Why restrict paths even after login? |
| `S/app.ts` 49–138, 169–245, 284–287 | Express mounts MCP separately, handles JSON, cookies, authentication, token management and routers. Identity travels in response locals. | Which credential wins? |
| `S/server.ts` 1 onward and `S/limits.ts` 6 | Local listener owns startup and shutdown. limiter takes a bucket policy and returns middleware with shared SQL accounting on Vercel. | What survives a cold start? |
| `packages/contracts/index.ts` 19, 56, 119–145 | Zod converts unknown values into allowed allergens, profiles, edits and snapshots. Shared shapes reduce drift. | Can a client set price? |
| `D/auth.ts` 25, 38, 69, 82, 110, 159–189 | issue, createUser, loginUser, resolveIdentity, updateProfile and withGenieToken bind credentials to profiles via Drizzle. | Why use different hash strategies? |
| `D/config.ts` 6, 75 and `D/client.ts` 7–23 | connection and maintenanceUrl validate targets. pg pool feeds Drizzle. Separate maintenance access from runtime. | Why a direct endpoint? |
| `D/data.ts` 38–71, `D/seed.ts` 12, `D/catalogue.ts` 4 | read and validate local records, upsert in stable order, return a projected restaurant/dish join. Preserve original IDs. | Why keep hostile descriptions in storage? |
| `D/schema.ts` 41–144, 168–315, 320–340 | pgTable definitions link identities, food, carts, confirmations, orders, messages and counters. SQL extends generated constraints. | What would schema-only recreation lose? |
| `S/search.ts` 11–51 | eligible, conflicts, distance, eta, total and search turn typed rows and filters into matches and estimates. Filter before pagination. | Why can two good filters still give a bad match? |
| `S/commerce/routes.ts` 9 | commerce adapts authenticated HTTP bodies to services and checks the extra-approval boundary. | Why exclude approval from MCP? |
| `S/commerce/policies.ts` 17–86 | merge combines restrictions, checkCost evaluates lines, due computes missing phases, translateConflict maps selected SQL races. | What is the difference between budget and approval? |
| `S/commerce/cart.ts` 36–76, 143–180, 254–259 | lockCart and inspect read owner, lines and catalogue under locks. cartService applies an action. validated demands checkout readiness. | How do two first adds serialize? |
| `S/commerce/checkout.ts` 20, 63–67, 100–end | previewOrder issues a token. authorize handles approveExtra or placeOrder using a locked snapshot and conditional update. | What rolls back if the event fails? |
| `S/commerce/orders.ts` 14, 104–106 | trackOrder reconciles due events, cancelOrder requests cancellation, listOrders reads owned history. One timeline per locked order. | Why can a GET write? |
| `S/mcp/contracts.ts` 6, 76, 92 | filters, input and output define typed operation maps. Strict argument parsing limits caller authority. | How would you add a tool? |
| `S/mcp/transport.ts` 9–end | mcp gates HTTP, authenticates and creates a disposable SDK handler per request. | Is a session header identity? |
| `S/mcp/tools.ts` 13, 72 | browse maps catalogue results to pages. build closes over identity and request ID and registers commerce handlers. | Where is quantity priced? |
| `S/mcp/client.ts` 8 and `S/genie/session.ts` 12–28 | connect discovers tools at a trusted endpoint. session manages temporary credentials and client cleanup. instrument bounds and records calls. | What if connection setup fails? |
| `S/genie/routes.ts` 33, 64, 123–248 | genie accepts owned conversations, streams tracking or dispatches typed actions through a claimed turn. | Why handle confirm separately? |
| `S/genie/state.ts` 25, 76–109, 129–148 | action validates requests. publicState hides sealed data. load, claim and save coordinate serialized state and messages. | What if the process dies mid-turn? |
| `S/genie/agent.ts` 21, 43–88, 184–219, 335–441 | chat combines text, history, profile and tools. quantityRequest handles common edits. execute and editing gate calls. price estimates usage cost. | Which paths bypass generation? |
| `S/genie/shop.ts` 20–111, 149–224, 289–362 | tighten, explicit and exclusions build rules. shop exposes search, check, edit, preview and approve over typed MCP calls. | Which constraints survive another client? |
| `S/genie/selection.ts` 6, 44 | delegatedMeal recognizes limited wording. bestMatch sorts a copy of options. Restrict automation to understood requests. | Why reject a condition? |
| `S/genie/memory.ts` 4 | preferences reads recent_orders, drops cancellations and counts purchases by dish. Returns frequent IDs and reduced history. | Why count orders instead of portions? |
| `S/genie/provider.ts` 14, 33 | quotaGate and generationFetch control provider availability and retries for generation HTTP requests. | Why avoid wrapping an entire turn? |
| `evals/dataset.ts` 29–46, `evals/runner.ts` 21, `evals/metrics.ts` 42, 105 | load and rubric supply offline checks. main drives isolated HTTP turns. measure and summary separate attempts and completions. | How do expected outcomes stay outside inference? |
| `ops/evidence.ts` 1 onward, `ops/stage.mjs` 10–59 | Saved rows become aggregate evidence. A separate staging script selects files for two deployments. | Why inspect the staged tree? |

### Schema and tests to open beside the source

Under `packages/db/migrations/`, `0000_right_redwing.sql` creates the base, `0001_ownership.sql` adds relational consistency and immutable snapshot triggers (34–41), `0002_oval_mephistopheles.sql` adds cart restrictions and protects order timing (4), `0003_request_limits.sql` supports shared counters. The historical 15-table check predates the counter table. A migration upgrade run exercises populated data.

`tests/database.ts` and `tests/fixtures.ts` isolate synthetic data. `tests/unit.test.ts` checks pure rules and provider simulations. `tests/integration.test.ts` crosses HTTP, SDK and SQL boundaries. `tests/harness.ts` supports scripted turns in `tests/genie.test.ts`. `tests/groq.test.ts` 9 exercises the adapter with scripted responses. `tests/browser.test.ts` 9 drives Chrome through Next. `tests/live.ts` is a distinct live path. Recorded local optimization logs show 21 unit, 91 integration-suite and one browser pass in separate invocations. These historical logs do not certify the exact current tree. The 97-test hosted milestone in [project status](../PROJECT_STATUS.md) predates local edits.

## 3. End-to-end request flow

> Order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I'm vegetarian.

This is a source trace of the local candidate, conditional on a signed-in web shopper with an address, empty cart, fresh conversation, available provider and eligible stock. It is not a claimed live transcript. Describe observable calls and decisions. Private model reasoning is unavailable.

1. **Submit.** `Page.run` creates a thread with POST `/api/genie` if needed, then POSTs `{kind:"chat", text:…}` to `/api/genie/<uuid>`. The proxy checks method, path and mutation origin, relays the session to Express and streams the reply. Login occurred earlier. The password does not travel on a turn.
2. **Authenticate and claim.** `app.ts` 169 and `genie/routes.ts` 33, 123 resolve the session, validate the action, read the owned conversation and recent messages, and conditionally update the original serialized state. A lost race returns 409. The response uses newline-delimited JSON. An abort signal combines timeout and disconnect. A five-second identity check can stop further work after logout.
3. **Connect.** `session` uses `withGenieToken`, inserts a short-lived digest, connects to the configured MCP endpoint and discovers tools. Each MCP POST authenticates independently. Neither the provider nor browser needs this bearer. No database transaction spans inference.
4. **Interpret.** `chat` checks provider availability, calls `store.constrain` then `view_cart`. `explicit` extracts budget 299, max_eta 30, diet veg, min_spice_level 3 and allergen peanut. “Under” subtracts one whole rupee. The ETA is an upper bound. A stricter saved budget or diet still wins. `delegatedMeal` accepts the affirmative prefix, generic target and recognized modifiers here. A named dish, condition, existing cart or earlier history disables this automatic branch.
5. **Generate and retrieve.** Given instructions, history and typed tools, the model still has to invoke `search_restaurants` for this shortcut. `agent.ts` 336–365 forces one portion and preserves the spice floor. `shop.search` tightens filters, forces open venues and defaults to six groups, capped at ten. `mcp/tools.ts` 13 reads `catalogue()`, an ordered SQL join. It computes the unit ceiling from budget divided by quantity, then `search` applies same-dish filters including city, diet, exclusions, price and ETA. MCP applies the spice range and restaurant rating before grouping. Up to five dishes per group reach the result.
6. **Explain the math.** For a hypothetical 5 km trip, travel is ceil(5 × 60 / 25) = 12 minutes. An 18-minute prep fits exactly. A ₹300 dish fails. A ₹280 dish containing peanut fails. A ₹280 eligible dish could pass if the saved budget permits it. These numbers illustrate the formula and identify no real catalogue record.
7. **Select once.** `bestMatch` ranks the returned shortlist by higher dish rating, shorter ETA, lower price, then dish ID. No match means no automatic add. A failed generation or absent search can still prevent progress. Never promise a global optimum.
8. **Mutate.** `shop.edit` resolves the option, calls `get_menu` for current eligibility and sends `add_to_cart` with quantity one and diet, budget and allergens. `cartService` locks the profile, active cart if present, lines and relevant catalogue records. It checks one venue, current facts and the full proposed total, persists the edit and versions the cart. A failed edit rolls back. A committed edit can survive a later preview failure.
9. **Review.** `shop.preview` calls `view_cart` again, checks address, calls `get_menu` per line and requests `preview_order`. `previewOrder` locks and validates, inserts the snapshot and digest and returns a five-minute credential. Genie compares versions, amount and ETA, seals the credential and emits a review card. For the simple successful path the seven MCP calls are view, search, menu, add, view, menu, preview. SDK discovery is separate.
10. **Authorize.** The shopper reviews the actual item, quantity, address, ETA and total. A new `confirm` action carries the matching handle. `shop.approve` opens the sealed credential and invokes `place_order` through trusted code. No model generation occurs. This example cannot reach the high-value branch under its cap. Section 5 covers a different, sufficiently funded cart.
11. **Commit and observe.** `authorize` rechecks the preview and commits the order. The UI refreshes state. `Tracking` opens GET `/api/genie/track/<order>`. SSE carries snapshots from repeated `track_order` calls. PostgreSQL calculates elapsed time under an order lock and persists missing events. The timeline can catch up after reload. A new connection can resume by reading current state.

**Debug drill.** If search succeeded but no order exists, inspect the last confirmed milestone. No add suggests tool selection or eligibility. Add without preview calls for a cart read and address/menu checks. Preview without a shopper action is expected. If placement lost its response, inspect Orders before any further write.

## 4. Technical decisions

These are engineering rationales inferred from the implementation unless recorded in [foundation decisions](decisions/001-foundation.md), [architecture](../ARCHITECTURE.md) or the day reports. Alternatives are discussion points, with no claim they were benchmarked.

| Choice | Benefit here | Cost and alternative |
|---|---|---|
| Strict TypeScript and Zod | Share action unions and infer MCP results while checking runtime JSON. | Schema upkeep and build complexity. Plain JS still needs validation. |
| Next.js App Router | React UI and a same-origin streaming proxy share one web deployment. | Additional hop and header handling. A single-origin SPA served by Express could simplify cookies. |
| Express | One router stack for REST, Genie and SDK HTTP handlers, directly testable with Supertest. | Explicit middleware order and error mapping. Next route handlers could consolidate hosting. |
| PostgreSQL | Transactions, row locks, composite references and triggers enforce multi-row consistency. | Lock waits and migration care. A document store would need a different atomicity plan. |
| Neon | Hosted PostgreSQL with pooled runtime and direct maintenance connections. | Network and connection limits. Local PostgreSQL makes isolated testing simpler. |
| Drizzle plus pg | Typed projections and transactions with raw SQL for precise clocks and conditional updates. | Manual trigger SQL needs review. Pure pg would add mapping code. |
| Official MCP SDK | Discovery and Streamable HTTP interoperability with external clients and Inspector. | Connection, validation and discovery overhead. Internal calls alone would skip the evaluator interface. |
| Gemini via AI SDK | Local default gemini-3.6-flash provided genuine streamed text and tool calls. | Quota and timeouts limited evidence. Deterministic browsing covers manual discovery. |
| Groq via AI SDK | Documented deployment uses openai/gpt-oss-120b behind the same tool boundary. | Throttling and variable completion quality. Separate 20B recovery changes the experiment. |
| Vercel | Two independent web and API deployments with managed request execution. | Cross-origin handling, duration limits and shared counters. A long-lived service could simplify streaming. |
| Playwright | Chrome verifies real proxy, cookie, responsive controls and timeline interaction. | Slower and dependent on browser setup. Component tests alone miss network boundaries. |
| GitHub Actions | Push and PR checks reproduce the build and disposable SQL tests. | Runtime and fixture upkeep. Local checks alone provide weaker shared evidence. |

## 5. Security and guardrails

### Identity and authority

- `D/auth.ts` 38–98 hashes passwords with Argon2id and verifies on login. Registration creates account, profile and credential atomically. A random 32-byte session secret is returned as an HttpOnly, SameSite Strict cookie, Secure in production. SHA-256 digests support lookup of high-entropy tokens. Defaults are 168 hours for sessions and 24 for normal bearers. Expiry and revocation are server checks. Logout revokes and clears.
- REST gives an explicit Authorization header precedence. A bad header cannot fall back to a cookie. MCP requires a bearer even if a cookie exists. Host and present Origin are checked, OPTIONS handles preflight, and authenticated JSON POST enters the SDK. The default MCP body cap is 32 KiB. `POST /api/eval/token` creates a separate passwordless simulation identity. No payload selects another owner.
- Genie’s three-minute bearer is removed in finally. Its authority comes from the owner. The restricted model tool list is enforced by orchestration. Avoid claiming the temporary token itself implements per-tool scopes. The SDK client rejects redirects and non-HTTPS remote endpoints.
- `state.ts` 87–108 derives a key with HKDF-SHA256 from session and conversation context and seals the confirmation with AES-256-GCM. Public state exposes a handle and review data. Model output cannot submit that handle as a browser action. The raw external MCP client does receive its own confirmation credential and must obtain informed consent. For ordinary direct API checkout the server cannot independently prove a human click.

### Deterministic controls and their limits

| Threat | Enforced rule | Evidence |
|---|---|---|
| Identity or price spoof | Strict schemas, credential-derived user, owner predicates, authoritative menu reads and relational constraints | integration 79, 402, 1335, 1603 |
| Diet conflict | Veg requires veg. Jain requires veg and Jain-friendly. Eggetarian excludes nonveg. Apply saved and additional rules together. | unit 27, integration 356, 1718 |
| Allergen omission | Normalize seven supported categories, reject unknown structured entries, union exclusions, compare dish labels. Common text patterns supplement model arguments. Unrecognized prose and inaccurate labels remain risks. | unit 52–60, genie 506 |
| Budget bypass | Minimum saved and requested ceiling, integer sum of unit price × quantity, 50 per line, 200 total units, signed integer bound. Extra approval cannot raise a budget. | unit 163, integration 1603 |
| Prompt injection | Preserve descriptions privately, omit them from projections, treat retrieved strings as data, validate edits and keep placement out of model tools. Names and model prose can still mislead. | integration 301, 574, genie 39, 171 |
| Closure or stale discovery | Genie searches open venues. Direct menu lookup rejects closed venues. Re-read current facts during writes and checkout. Hours text is informational. | integration 603, 1744 |
| Concurrent turns | Compare-and-swap state with a 150-second lease, clear pending in the persisted claim, save messages atomically with state. A lost response requires reconciliation. | genie 101, 320, 411 |

Here and below **unit**, **integration** and **genie** plus a number mean the starting line of the test in `tests/<name>.test.ts`. The prompt influences behavior. Only code can reject a malformed argument, lock a row, refuse an expired credential or roll back a partial write. Even deterministic text parsing has limited language coverage. Spice, exact targets and ETA receive Genie checks. The durable edit restriction payload contains diet, budget and allergens. Avoid promising every conversation preference is a universal SQL constraint.

### Checkout whiteboard

1. `previewOrder` binds cart ID and version, profile version, owner, restaurant, current snapshot, amount and extra flag to a random 32-byte credential. Store its digest and expiry from the database clock. Two previews may coexist.
2. Cart changes invalidate pending records. Profile changes increment the version and make older previews unusable. Genie also drops pending handles on other actions. Losing a UI handle and invalidating a database record are distinct events.
3. On confirm, check handle and stage. Above ₹2,000 the first click rotates the handle to `extra` and places nothing. The second action calls `/api/orders/approve-extra` with the web session and exact Origin. The route rejects Authorization headers. It records `extra_approved`. Trusted code then calls placement separately. Exactly ₹2,000 uses ordinary confirmation. See integration 642, 973 and genie 138.
4. `authorize` locks profile → active cart → matching confirmation, rejects consumed, invalidated and mismatched versions, then rebuilds the canonical snapshot under line and catalogue locks. Compare deep equality, total and extra flag. Shared catalogue locks coordinate with price updates.
5. Sample `clock_timestamp()` after waiting. Preserve microseconds in text and require expiry strictly later than that instant, unused and valid, in the conditional update. Transaction-start time could accept an expired preview. See integration 795.
6. For placement, consume, insert order, line snapshots and PLACED event, submit and version the cart and invalidate siblings in one transaction. A unique confirmation reference backs up service checks. An event failure rolls everything back. Two callers can race but only one wins. A retry can return an error after a successful commit, so check history. See integration 703, 843, 990.
7. Status advances PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED. Cancellation is allowed only in the first two phases after catch-up. CANCELLED is terminal. Default step is 15 seconds per order, independent of the estimated delivery minutes. There is no courier feed.

## 6. Real failures and fixes

### Read the evidence correctly

[Evaluation report](EVALUATIONS.md) and [optimization notes](OPTIMIZATION.md) distinguish the original full Groq assessment from the December 27 local candidate. The saved rows agree with the following comparison, checked offline with `ops/evidence.ts` and paired pass flags. No fresh inference was needed.

| Groq GPT-OSS 120B | groq_paced | deadline_120b |
|---|---:|---:|
| Passed / attempted | 23/40 (57.5%) | 28/40 (70%) |
| Completed including deterministic | 37 | 38 |
| Genuine model passes / model completions | 18/32 | 23/33 |
| Deterministic completions, all passing | 5 | 5 |
| Interrupted | 3 | 2 |
| Successful add cases / previews / confirmed orders | 0 / 0 / 0 | 1 / 1 / 1 |
| Observed violation cases | 0 | 0 |
| MCP operations / provider attempts | 74 / 74 | 81 / 76 |
| Median / mean / P95 ms | 991 / 1759.3 / 6290 | 973.5 / 2013.4 / 8483 |
| Partial estimated USD equivalent | 0.05195504 | 0.06060998 |

**Defensible claim.** The observed difference is +12.5 percentage points. Paired outcomes show 22 common passes, 11 common failures, six gains and one loss to rate limiting. Only one gain involved placement. Missing previews remained at three. The candidate also had five catalogue mismatches, one missing and one extra clarification, one service/stream failure and one throttle. A feasibility heuristic cannot establish universal impossibility. Zero detected violations cannot establish safety.

Same model, data, ordering, scorer, 95-second setting, seven steps, 16 calls and 38-second inter-case pause. Candidate request ceiling 80. Timing excludes pauses. Known sample, nondeterminism, multiple changes and throttling limit attribution. P95 increased. Do not claim a general speedup, a paid bill or 70% checkout success.

Earlier Google five-attempt evidence was 1/5. The separate Google readiness sample was 2/10 with one order. Groq 20B recovery passed one of three previously interrupted cases. Neither changes the 120B baseline. The hosted demonstration and scripted tests have different populations. See [Day 4](DAY4.md), [Day 5](DAY5.md) and [deployment](DEPLOYMENT.md).

### Incident cards

Each card gives the observed problem and detection, fix or mitigation, regression evidence and a limit to mention. Review findings are potential defects caught during development. They do not establish production incidents. Related coverage is identified when no exact reproduction is documented.

1. **Editable order timing.** [Day 2](DAY2.md) schema review found ETA could be edited. A missing database guard allowed historical estimates to drift. Migration 0002 line 4 protects ETA and step duration (`85f0409`). Integration 703, especially 741, exercises immutable timing. The trigger depends on applying SQL migrations. Review generated schema and handwritten rules together.
2. **Cancellation near a phase boundary.** [Review findings](REVIEW.md) identified JavaScript timestamp truncation and a second clock sample after deciding eligibility. `commerce/orders.ts` 14–60 now uses one post-lock instant and SQL arithmetic. Unit 178 and integration 891, 1018 cover transitions and races. They cannot exhaust all microsecond interleavings. Choose one decision instant.
3. **Race tests could pass sequentially.** Day 2 review found simultaneous HTTP requests did not establish actual overlap. Integration 703 now holds the profile lock and observes blocked waiters. Integration 795 and 990 exercise expiry and price waits. See `003a73c` for verification history. Other races remain less controlled. Test contention directly.
4. **Inconsistent seed lock order.** Review found upserts followed caller input order. `D/seed.ts` 12 sorts by ID before writing. Integration 288 checks repeat seeding and preservation, with no documented concurrent deadlock reproduction. Consistent order reduces risk. Avoid claiming a deadlock occurred.
5. **Test traffic hit the shared IP limit.** [AI usage](AI_USAGE.md) records an expanded HTTP run exhausting loopback quota. `tests/integration.test.ts` 14–15 sets test-only limits of 1,000. The suite reran successfully. Integration 1787 separately checks shared counters. This does not measure production capacity. Keep fixture throughput separate from production policy.
6. **Budget error obscured the next decision.** Day 2 review records insufficient distinction between over-budget and high-value approval. `commerce/policies.ts` 31–56 reports proposed total, excess and a separate extra flag. Unit 163 and integration 973 cover related boundaries. A flag cannot authorize overspend. Explain refusal and recovery independently.
7. **A slow model left a cart without review.** [Day 5 measurements](DAY5.md) show a 60,021 ms timeout during a third generation after addition. `agent.ts` 390–404 expedites qualifying single-item previews. Genie 486 covers the slow path. A separate genuine 95-second configuration reached preview in 55,032 ms and needed a later click. Two variables changed. Reduce unnecessary inference without claiming a measured causal gain.
8. **Gemini service and daily quota failures.** Day 4 and early evaluation logs show 503s, timeouts and daily 429. `provider.ts` 14, 33 gates the Pacific day and bounds buffered 503 retries. Unit 213–261 distinguishes short limits, interrupted streams and cancellations. A process-local gate cannot restore quota or coordinate all replicas. Preserve failed attempts.
9. **Groq throttle after a cart addition.** The pilot recorded a short 429 with no placement. `130c5f8` and `agent.ts` around 283 bound rejected-generation waits. Up to three short waits are possible, with a 40-second individual bound. A 41-second instruction still failed in the baseline. `tests/groq.test.ts` 9 covers the adapter and genie 411 covers uncertain writes. These do not prove live quota recovery. Retry only the rejected generation.
10. **Model omitted exclusions.** Synthetic reproduction in [AI usage](AI_USAGE.md) showed tool filters could omit a stated allergy. `130c5f8` and `shop.ts` 45–110 extract common exclusion phrases independently. Genie 506 and 572 exercise omission. Language coverage and catalogue truth remain limited. Keep saved structured restrictions authoritative.
11. **Spice bounds weakened across turns.** Synthetic follow-ups reproduced a looser range. `shop.ts` 20–43 now intersects lower bounds by maximum and upper bounds by minimum. Genie 526 protects both directions. This is conversation policy with finite wording support. Test a second turn with weaker arguments.
12. **Delegated order stopped at discovery.** Baseline trace showed cart read and search without an add or preview. Missing arguments prevent a specific diagnosis of model intent. Local `selection.ts` 6, 44 and `agent.ts` 336–365 rank and prepare one eligible serving after qualifying search. Unit 349, 367 and genie 544, 556, 660 distinguish delegation from browsing. One candidate checkout succeeded. Other missing previews remain. Selection authority ends at review.
13. **Repeated retrieval used scarce steps.** The early Google trace recorded three searches, and baseline traces include repeated discovery. Arguments were unavailable, so identical calls are unproven. `shop.ts` 149–199 compares serialized parameters within a turn and clears reuse on edit. Genie 556 covers repeated reads. Refined searches and fresh preview checks must still run. Measure repeated arguments before attributing savings.

**Unresolved debugging example.** [Evaluation evidence](EVALUATIONS.md) retained a 340,319 ms Google attempt despite a 95-second configured deadline. No established cause or verified fix. Genie 454 checks scripted timeout cleanup. Instrument cancellation propagation, stream completion and teardown separately before proposing a diagnosis.

## 7. AI usage and engineering judgment

Read [AI usage](AI_USAGE.md) alongside [Day 2](DAY2.md), [Day 3](DAY3.md), [Day 4](DAY4.md) and [Day 5](DAY5.md). Day 1 evidence is in [review](REVIEW.md) and [project status](../PROJECT_STATUS.md). A commit identifies a change and chronology. It cannot establish who conceived or typed each line.

| Record | What it supports |
|---|---|
| Operator actions | User configured pooled Neon, authorized catalogue upload, authenticated Vercel, confirmed free plans and authorized publication and CI verification. Only claim personal work you can substantiate. |
| Foundation and commerce | Codex documented implementation and review of schema, API, auth, tests, locks, migrations and docs. Compare `4a333c3`, `823d5cf`, `36f4652` and `e71592c`. |
| MCP and UI | Codex adapted SDK services, browser controls, proxy, provider orchestration and tests. Compare `df8b34c`, `874b18a`, `d7219fc`, `9208276` and `7897831`. |
| Deployment and evaluation | Codex documented staging, deployment, running and analyzing tests and evaluations. See `4f55ac0`, `885ea76`, `130c5f8`, `b9bf468` and `fa2fa77`. Local candidate changes are outside HEAD at this snapshot. |
| Independent signals | PostgreSQL assertions check durable outcomes, Chrome exercises UI, Inspector checks the protocol, hosted CI runs synthetic tests, provider HTTP evidence distinguishes real generations. Codex self-review is not an independent human audit. Scripted showcase screenshots do not prove model quality. |

**A truthful way to introduce assistance.** “Codex assisted extensively with implementation, tests, reviews and documentation. The records distinguish operator approvals from code generation. I can walk through how the design handles a failed edit, stale confirmation and conflicting evaluation denominators.” Use the final sentence only after you can demonstrate it.

**Personal readiness check.** Draw the request path without notes. Explain why an external MCP client has different consent responsibilities. Predict the result of a concurrent profile edit. Find the test proving rollback. Explain why the model can omit an exclusion and how the code compensates. Recalculate 28 passes. Identify a decision you actually made, what evidence informed it and what you would change. If you cannot substantiate authorship, explain your present engineering judgment instead.
