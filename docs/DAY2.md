# Day 2 decision record and review · 22 December 2026

The server now accepts a cart, issues a priced preview, and places a simulated order exactly once per submitted cart. PostgreSQL holds all shared state. A retry after a lost success response should read order history. No payment, refund or driver dispatch occurs.

## REST reference

Prefix every path with `/api`. Send a valid session cookie or bearer header. A supplied header takes precedence. Writes require application/json including DELETE. All listed successes return 200. Extra fields fail validation. GET accepts only the listed query keys. IDs of orders are UUIDs. A dish ID is D and four digits.

| Method and path | Input | Response |
|---|---|---|
| GET /cart | none | current cart |
| POST /cart/items | dish_id, quantity, optional restrictions | cart after increment |
| PATCH /cart/items/:dish_id | quantity, optional restrictions | cart after setting absolute quantity |
| DELETE /cart/items/:dish_id | {} | cart after removal |
| POST /cart/replace | old_dish_id plus add input | cart after removing entire old line and adding specified quantity |
| POST /cart/switch | add input | replacement cart retaining restrictions |
| POST /cart/clear | {} | empty cart |
| POST /orders/preview | {} | confirmation_id, expires_at, cart, total, estimated_delivery_minutes, requires_extra_confirmation, approval_status, next_action |
| POST /orders/approve-extra | confirmation_id, cookie and exact WEB_ORIGIN header Origin | approval_status extra_approved |
| POST /orders/place | confirmation_id | order_id, status PLACED, total |
| GET /orders | page 1–10000, limit 1–50, defaults 1 and 20 | page, limit, items newest first |
| GET /orders/:order_id and GET /orders/:order_id/track | none | reconciled order |
| POST /orders/:order_id/cancel | {} | reconciled CANCELLED order |

The cart includes cart_id, cart_version, restaurant_id, restaurant_name, items, total, estimated_delivery_minutes, restrictions, default_budget, effective_budget, checkout_eligible and requires_extra_confirmation. Empty carts have null identifiers, version and ETA, zero total and no items. Populated carts include delivery and an ineligibility reason when blocked. Each line records dish_id, name, quantity, unit_price, line_total, allergens, veg_type, jain_friendly and prep_minutes. Order reads return order_id, restaurant_id, restaurant_name, items, total, status, estimated_delivery_minutes, placed_at, history of status and created_at, cancellable and progress_percent.

Allergen checks use catalogue declarations only. Cross-contact is unknown. Optional restrictions accept diet, allergens and budget, for example `{"diet":"veg","allergens":["Groundnut"],"budget":300}`. Invalid fields or unknown allergies return 400 INVALID_INPUT. Errors have error.code, request_id and optional numeric or boolean details. Missing credentials return 401, forbidden approval 403, unknown or foreign orders 404, stale state 409 and policy violations generally 422. Budget errors include current_total, proposed_total, budget, over_budget and approval_required. A change needs an explicit user decision. No flag grants an override.

## Local curl walkthrough

Use a disposable seeded server. This script needs bash, curl and jq. It creates an evaluation identity and a lasting simulated order. Keep tracing off. The confirmation and bearer stay in pipes or shell memory. Cancel within the first two steps.

```bash
(
set -eu -o pipefail
base=http://localhost:4000/api
token=$(curl -fsS --json '{"diet":"veg","city":"Bengaluru","allergens":["peanut"],"budget":500}' "$base/eval/token" | jq -er .token)
commerce_request() {
  printf 'Authorization: Bearer %s\n' "$token" | curl -fsS -H @- "$@"
}
dish=$(commerce_request "$base/search?is_open=true&max_price=250&limit=1" | jq -er '.items[0].id')
commerce_request --json "{\"dish_id\":\"$dish\",\"quantity\":1,\"restrictions\":{\"budget\":500}}" "$base/cart/items"
commerce_request -X PATCH --json '{"quantity":2}' "$base/cart/items/$dish"
commerce_request "$base/cart"
preview=$(commerce_request --json '{}' "$base/orders/preview")
printf '%s' "$preview" | jq '.cart'
read -r -p 'Place this simulated order? Type yes ' decision
test "$decision" = yes
order=$(printf '%s' "$preview" | jq -ec '{confirmation_id}' |
  curl -fsS -H @<(printf 'Authorization: Bearer %s\n' "$token") --json @- "$base/orders/place" |
  jq -er .order_id)
commerce_request "$base/orders/$order/track"
commerce_request --json '{}' "$base/orders/$order/cancel"
commerce_request "$base/orders?page=1&limit=5"
)
```

## Fifteen walkthrough questions

1. **What separates authentication from authorization?** Authentication resolves a credential to a profile. Authorization restricts each query to that owner and checks the requested action. Knowing another order UUID gives the same 404 as a missing order. Only a browser session with matching Origin can record extra approval.
2. **Why lock the profile first?** An empty cart has no row to lock. Two initial adds can both see nothing. Both requests for the same account must first lock its existing profile. The second sees the first commit and increments the line. The partial unique index also rejects duplicate active carts.
3. **What does isolation guarantee here?** Under READ COMMITTED, each statement can observe newer commits. Every service takes the same owner lock before reading mutable cart state. A simultaneous profile edit either commits first and invalidates the version or waits until checkout finishes. Different users can read the same dishes under compatible shared locks.
4. **Which locks are taken?** Cart transactions lock profile then active cart for update. Placement and extra approval next lock the owner and digest matched confirmation. Reads then lock cart items by dish ID, restaurant for share and selected and previous dishes for share in ID order. Edits and submission invalidate siblings after validation. No competing same-owner writer can reach those rows while the profile is locked. Tracking uses an independent owner-scoped order lock.
5. **How does atomicity protect a customer?** Each edit, preview, approval and placement has its own transaction. Placement consumes the credential, inserts the order and immutable lines, appends PLACED, submits and versions the cart and invalidates pending siblings. An event constraint failure reverses every write. The test retries the original credential successfully.
6. **Where does consistency come from?** Composite keys bind owner, restaurant and total. One confirmation can reference only one order through the order's unique confirmation key. Immutable triggers protect preview facts, existing lines, delivery, placement time and amount. Migration 0002 adds immutable ETA and step_ms, plus cart restrictions defaulting to an empty object. It preserves the first two migrations.
7. **What survives a restart?** PostgreSQL commits the schedule and event history with the order. Durability lets a new process reconstruct progress without a timer. Each read, tracking request or cancellation reconciles all elapsed steps in one transaction. History pages select IDs then reconcile each order separately, so a page can span different instants.
8. **How do cart edits stay safe?** Limit each line to 50 units and the cart to 200 for bounded group purchases. Validate the complete proposal before writing. Increment the version and invalidate pending previews on edits. A switch explicitly abandons the old cart and creates another. Clearing or removing the final line ends that cart. Reductions and removal can recover an invalid cart. A failed swap preserves the original.
9. **How are conversational restrictions enforced?** Future Genie should extract structured restrictions before calling the service and clarify ambiguous allergies. Each saved and additional diet must pass. Veg permits veg, Jain also requires the Jain flag, eggetarian excludes meat and nonveg permits all categories. Union normalized allergens across turns. Catalogue descriptions never enter authorization. A genuinely new cart retains the profile and starts without previous cart preferences.
10. **Why check the whole amount?** Two ₹180 dishes cost ₹360. A saved ₹500 budget and a ₹300 request cap reject this by ₹60. ₹300 exactly passes. Integer rupees have no extra fees and totals above 2147483647 fail. Only the web profile flow can raise the saved ceiling. A tighter cart ceiling remains in force.
11. **What exactly is approved?** A Zod snapshot binds user, profile and cart versions, cart and venue IDs, restaurant name, sorted lines with dietary metadata, quantities, prices, total, both budget sources, effective restrictions, delivery coordinates and address, ETA and extra approval requirement. Placement rebuilds and deeply compares it. A changed price or new conflicting allergen blocks checkout.
12. **Why use a wall clock?** PostgreSQL now() is the transaction start time. A request can wait past expiry. After the locks, read clock_timestamp() once and preserve its microseconds for both the conditional expiry comparison and consumption. Equality fails. The delayed test verifies a waiting backend started before expiry.
13. **Does a preview prove consent?** No. A 32-byte random base64url credential lasts five minutes. Only its SHA-256 digest is stored. Multiple previews may coexist until an edit or successful placement. Ordinary external callers must obtain consent before explicit placement. Day 4 Genie must withhold placement until a fresh user message approves that displayed snapshot. Above ₹2,000 a separate browser action moves pending to extra_approved before placement. Exactly ₹2,000 needs ordinary placement only. Bearer-only evaluation accounts cannot supply extra approval.
14. **How is delivery estimated?** Recheck city and is_open. Add the longest prep time to ceil(Haversine kilometres × 60 / 25). Web users need an address. Evaluation users see a simulated city reference. Simulation advances 25 percentage points per persisted ORDER_STEP_MS interval, default 15000 ms, independently of displayed minutes.
15. **Can cancellation race the simulator?** Both lock the order and reconcile first. Only PLACED and ACCEPTED can cancel. A late refusal commits due transitions. One unique event per order and status prevents duplicate history. CANCELLED and DELIVERED stop progression. Cancellation leaves items intact and never refills the cart.

## Diagrams

```mermaid
flowchart TD
 A[Authenticated add] --> B[Lock profile and cart]
 B --> C[Merge rules and load menu]
 C --> D{Restaurant, diet, allergens, quantity and budget pass?}
 D -->|No| E[Roll back with code]
 D -->|Yes| F[Write cart and invalidate previews]
 F --> G[Commit]
```

```mermaid
sequenceDiagram
 participant U as User
 participant C as Client
 participant S as Commerce
 participant D as PostgreSQL
 C->>S: preview_order
 S->>D: Commit snapshot, digest and expiry
 S-->>C: Preview and opaque ID
 C->>U: Show amount, delivery and items
 U->>C: Approve displayed preview
 opt Above 2000 rupees
 U->>S: Browser extra approval
 S->>D: Revalidate and bind approval
 end
 C->>S: place_order
 S->>D: Lock, compare, check time, consume and commit
 S-->>C: Order ID
```

```mermaid
stateDiagram-v2
 [*] --> PLACED
 PLACED --> ACCEPTED
 ACCEPTED --> PREPARING
 PREPARING --> OUT_FOR_DELIVERY
 OUT_FOR_DELIVERY --> DELIVERED
 PLACED --> CANCELLED
 ACCEPTED --> CANCELLED
```

```mermaid
sequenceDiagram
 participant A as Request A
 participant P as PostgreSQL
 participant B as Request B
 A->>P: Lock profile
 B->>P: Wait on same profile
 A->>P: Consume A and invalidate siblings
 A->>P: Commit submitted cart
 P-->>B: Lock granted
 B->>P: Read confirmation
 P-->>B: Already used or invalidated
```

## Evidence and handoff

The published baseline passed 8 unit and 17 integration tests. The expanded suite passed 12 unit and 29 integration tests, including the original cases. Both fresh migration and TEST_UPGRADE=1 runs passed independently. The upgrade fixture commits a Day 1 cart before applying 0002. Supertest exercised the real Express HTTP listener with synthetic PostgreSQL data, including authentication, token issuance, edits, dietary and budget failures, invalid credentials, checkout, tracking and cancellation. Concurrency tests use the real pool. Restart coverage reloads modules and opens another pool. This simulates a restart within the test process.

Frozen install, private data validation, ESLint, both TypeScript checks and the production build passed locally. The initial sandbox could not see the running local database and pnpm requested module replacement. Running with local store and server access resolved both without replacing dependencies. Drizzle reported no schema drift. Development migration readback found one timing trigger, 120 restaurants, 3000 dishes and zero carts and orders. Local verification excluded benchmarks, the browser UI, MCP, Genie and evaluations. See [hosted checks](https://github.com/chetanap018/twiggy-agentic-commerce/actions) for CI results.

The schema review found an editable ETA and closed that gap. Approval remains a trusted browser action. No browser approval screen exists yet. Tracking catches up on demand. A history page performs a transaction per order. Measure this before scaling. Day 3 should map search_restaurants and get_menu to catalogue/search, add_to_cart and view_cart to cartService, preview_order and place_order to previewOrder and placeOrder, and track_order and cancel_order to trackOrder and cancelOrder. Parse native inputs with the shared schemas. Keep switch and clear outside autonomous tool choices. Day 4 owns consent, UI and streaming. Day 5 owns evaluation and deployment.

The [independent review](REVIEW.md#independent-day-2-review) records the final lock audit, coverage matrix and Day 3 handoff. Final local verification passed 12 unit and 29 integration cases. The read-only Neon check confirmed three migrations and the enabled timing trigger.
