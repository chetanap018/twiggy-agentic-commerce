# Architecture

## Design trade-offs

- **Shared commerce rules.** REST and MCP use the same transactions. This keeps checkout checks consistent, but a policy regression can affect both clients.
- **Remote MCP.** Genie exercises the public interface that external clients use. Each turn pays for an authenticated network connection, so a lost write response requires reconciliation before retrying.
- **Catalogue search.** Scanning the ordered join keeps combined filters easy to inspect at 3,000 dishes. A larger catalogue would require measuring query cost and moving more filtering into indexed queries.

## Service boundaries

```mermaid
flowchart LR
  Next --> REST
  REST --> Commerce
  Commerce --> Drizzle --> PostgreSQL
  Genie --> Orchestrator --> MCP
  External --> MCP
  MCP --> Commerce
```

Two Vercel projects serve the workspace. See [production evidence](docs/DEPLOYMENT.md). twiggy-genie-web runs Next.js. twiggy-genie-api exports Express from apps/server/src/app.ts as a single Node.js function. The local listener is excluded from uploads. Fluid compute can run concurrent requests in one instance. Only the module-level Neon pool and provider backoff hints are reused. Vercel manages idle pool cleanup. Each MCP POST gets its own stateless handler, and each Genie turn connects over public HTTPS with a temporary user credential. The web proxy and API never hold a commerce transaction open across inference.

```mermaid
erDiagram
 users ||--|| user_profiles : owns
 users ||--o{ sessions : signs_in
 users ||--o{ mcp_tokens : authorizes
 users ||--o| user_preferences : stores
 users ||--o{ conversations : starts
 conversations ||--o{ messages : records
 restaurants ||--o{ dishes : offers
 users ||--o{ carts : owns
 restaurants ||--o{ carts : supplies
 carts ||--o{ cart_items : contains
 dishes ||--o{ cart_items : selects
 carts ||--o{ order_confirmations : versions
 users ||--o{ order_confirmations : owns
 order_confirmations ||--o| orders : permits
 restaurants ||--o{ orders : fulfills
 users ||--o{ orders : owns
 orders ||--|{ order_items : snapshots
 dishes ||--o{ order_items : identifies
 orders ||--o{ order_status_events : records
```

## Day 1 implementation

Neon PostgreSQL is the development store. Express uses a pooled connection with certificate verification. Schema changes and catalogue imports use a direct connection to the same branch. Interactive transactions keep one pg client through commit or rollback. Integration tests use an isolated schema in a separate PostgreSQL database with synthetic records.

The final verification queried Neon in a read-only transaction. The 15 public table names matched the application schema, with 120 restaurants and 3,000 dishes. All 8 unit and 17 integration tests passed. Cart, order and conversation tables provide storage constraints only. Their application workflows are planned.

Registration atomically inserts account, profile and session after Argon2id hashing. Login verifies the hash and issues a fresh 32-byte random credential. Only its SHA-256 digest persists. Logout timestamps revocation. Cookies are HttpOnly, SameSite Strict and Secure in production. Browser writes require a trusted origin when present and JSON except logout. Public evaluation requests create passwordless simulated accounts with a fresh bearer token. Explicit Authorization takes precedence and invalid credentials fail closed. The selected credential table joins to the owner's profile and checks expiry and revocation. PATCH requires a web session and increments profile_version. No client selects a user ID.

Search scans the ordered catalogue join for this bounded dataset. A dish must pass saved and requested diets, both allergen lists and every other filter before restaurant deduplication and pagination. This trades throughput for easily audited semantics. Push filtering into SQL if the dataset grows. No raw descriptions leave the projection. is_open controls availability and open_hours is informational.

Haversine uses Earth radius 6371 km. Travel is ceil(km × 60 / 25) minutes plus dish prep. Current same-restaurant items prepare in parallel using maximum prep. This ignores roads and traffic. Profiles start at the following reference points, also used for anonymous estimates in each restaurant city. An address alone does not geocode. Supply coordinates together. Profile changes lock the row. A new city or changed address resets missing coordinates to that city’s reference point. Sending the same city preserves a custom location. Moving the coordinates or changing city clears an old address unless the request also supplies one. The server validates geographic ranges but cannot verify street or municipal boundaries.

|City|Latitude|Longitude|
|---|---:|---:|
|Bengaluru|12.9716|77.5946|
|Mumbai|19.076|72.8777|
|Delhi|28.6139|77.209|
|Hyderabad|17.385|78.4867|
|Chennai|13.0827|80.2707|
|Pune|18.5204|73.8567|

## Database and transport boundaries

The local listener checks six tables before startup. The Vercel function has no listener or startup query. Health reports liveness only. Each process uses up to five pg connections by default. Local shutdown stops new requests, drains active requests and closes the pool. A transaction uses a single checked-out connection. Use the direct endpoint for schema changes and tests. The application can use the Neon pooled endpoint without relying on session state.

REST uses the supplied Authorization header first. Only its absence permits web-cookie lookup. Public catalogue browsing is anonymous when no credential was supplied. An invalid credential returns 401. MCP calls authenticateBearer independently and rejects cookie-only requests. Both sides of the catalogue join project explicit fields. Tool schemas further restrict returned fields. Policy decisions never read free-text descriptions or the validator's outlier report.

## Schema invariants after migration 0001

The composite keys link (cart, owner, restaurant) to a preview and (preview, owner, restaurant, total) to an order. Items must reference a dish from the same restaurant as their parent. Unique targets add index writes but protect consistency for every writer. The database rejects nonpositive versions, consumption outside the validity interval, edits to bound preview fields, changes to order identity and address, and updates or deletes to existing line snapshots. Migration-only triggers are part of the design. Drizzle-generated metadata alone cannot reproduce them.

Cart lines and messages use cascade deletion with their parent. Other references normally block deletion. Day 2 must restrict insertion of new order lines, enforce the exact snapshot contents and consent, compare live versions and totals, reject stale or invalid previews, and serialize cancellation and simulator transitions. No database check alone proves human approval. Unique events prevent duplicate statuses, not illegal transition order. Never send the server an owner ID to select a different user's data.

## Day 2 checkout

See the [commerce decision record](docs/DAY2.md) for transaction boundaries, diagrams and API contracts. The profile lock serializes each owner's cart writes. Placement locks the matching confirmation before rebuilding the cart and checking wall-clock expiry. Order reads reconcile persisted events under an order lock. No background worker runs.

## Day 3 request isolation and shared transactions

```mermaid
flowchart TD
  A[Client A] --> H[Express Host and Origin checks]
  B[Client B] --> H
  H --> T[Bearer lookup per request]
  T --> SA[SDK factory with profile A]
  T --> SB[SDK factory with profile B]
  SA --> V[Strict typed tools]
  SB --> V
  V --> S[Catalogue and search]
  V --> C[Owner-scoped commerce functions]
  REST --> C
  C --> L[Profile lock and cart or order transaction]
  L --> PostgreSQL
```

```mermaid
sequenceDiagram
  participant Client
  participant MCP
  participant Browser
  participant Commerce
  Client->>MCP: preview_order
  MCP->>Commerce: previewOrder(owner)
  Commerce-->>Client: Snapshot and five-minute key
  Client->>Client: Obtain informed approval
  opt Total above INR 2000
    Browser->>Commerce: Session and exact Origin approve-extra
  end
  Client->>MCP: place_order(key)
  MCP->>Commerce: Same placeOrder as REST
  Commerce->>Commerce: Lock, revalidate, consume and insert atomically
  Commerce-->>Client: Order or safe failure
```

PostgreSQL owns all durable state. HTTP request IDs and JSON-RPC IDs correlate messages only. Every request gets a new handler and authenticated closure. Closing the handler releases SDK resources without affecting the shared pool.

## Day 4 browser boundary decision

Keep the host-only HttpOnly, SameSite=Strict session cookie and Secure in production. Treat the two production origins as separate sites. Browser requests should use a same-origin Next.js server route at /api on the frontend domain. Forward only allowlisted REST routes to a fixed HTTPS Vercel upstream. Preserve the verified browser Origin, forward only the session cookie, relay Set-Cookie without Domain and disable caching. Configure WEB_ORIGIN as the exact public frontend origin. Reject untrusted mutation origins before forwarding. Do not synthesize a trusted Origin for arbitrary callers. External MCP clients connect directly to the HTTPS backend.

The trusted orchestrator owns its MCP credential and pending confirmation. Exclude place_order from model-callable actions. Only trusted code may submit the unchanged preview after a separate browser confirmation and any required high-value approval. Day 4 implements this proxy and keeps placement outside the model tool set. See [cookie semantics](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie).

## Day 4 local implementation

The web app uses the App Router handler under apps/web/app/api. Browser routes and the external MCP endpoint remain separate. Express owns provider calls, encrypted approvals and turn leases. Saved conversation state is serialized in the existing text column. Each claim uses a conditional UPDATE against the complete previous value and each final write inserts both messages atomically with state. Migration 0003 adds only shared request counters. The trade-off is bounded conversation state rewritten on every turn and up to 150 seconds of recovery after a crash.

See the [Day 4 data flow and checkout sequence](docs/DAY4.md) for the exact trust boundaries. recent_orders is the fourteenth MCP operation. It reuses the owner-scoped order list and simulator. The model sees a smaller, non-cancelled history and cannot grant consent. The Next proxy does not expose the underlying placement or extra-approval routes.

Dictation and on-demand playback use browser speech APIs. Dictation only edits the draft. Language selection and playback state stay in the frontend. Audio processing may depend on browser vendor services. The timeline displays committed history from authenticated tracking events. Model text cannot advance it. The server records available token counts per completed provider step on an interrupted turn and only estimates cost from final usage totals.

### Provider failure handling

The Google adapter handles Gemini retries separately from the Groq policy described below. A per-turn budget allows up to two retries of buffered generation requests rejected with HTTP 503. A daily 429 closes a process-local gate through the Pacific day. Provider calls share the turn deadline. No retry wraps an MCP or approval call. Uncertain edits stop generation and trigger a best-effort read of the owner’s cart. The UI refreshes authoritative state after a failure. A validated preview ends model generation and requires separate browser approval. Exact rupee targets live in conversation state, with independent checks on menu candidates and checkout snapshots. See [Day 4 measurements and trade-offs](docs/DAY4.md#publication-review-on-24-december-2026).

## Day 5 deployment design and evidence boundary

```mermaid
flowchart LR
  B[Browser] -->|session and exact origin| V[Vercel Next proxy]
  V -->|fixed HTTPS origin| A[Vercel Express]
  C[External SDK] -->|bearer| M[Vercel /mcp]
  A --> G[Genie turn lease]
  G -->|bounded model tools| L[Gemini or Groq]
  G -->|temporary owner bearer| M
  M --> S[Shared commerce transactions]
  A --> S
  S --> N[(Neon pooled PostgreSQL)]
  G --> N
```

The deployment uses Groq openai/gpt-oss-120b. A short provider Retry-After on a rejected buffered Groq generation permits up to three bounded waits per turn. Neither the approval action nor an MCP write participates in model retries. The evaluator instead uses a loopback Express listener, isolated PostgreSQL schema and authorized catalogue. Only evals reads expected outcomes for scoring. Explicit browser actions travel separately from model calls. The proxy forwards NDJSON and SSE with abort signals. A lost response requires reconciliation before another action.

```mermaid
stateDiagram-v2
  Active --> Reviewed: validated locked snapshot
  Reviewed --> Active: edit or expired authorization
  Reviewed --> Placed: ordinary confirmation and revalidation
  Reviewed --> Extra: high value confirmation
  Extra --> Placed: independent browser approval and placement
  Placed --> Cancelled: still eligible after catch-up
  Placed --> Delivered: persisted timed transitions
```

The conversation lease prevents conflicting saves. Database versions, snapshot comparison and conditional consumption remain necessary when a different client changes the underlying cart. One MCP session per turn simplifies credential isolation at the cost of discovery latency. On Vercel, atomic PostgreSQL upserts coordinate expiring rate counters across replicas. The web proxy authenticates its client IP header using PROXY_SECRET. Direct calls use the platform IP header. Genie MCP requests may share an egress bucket. Each tracking connection performs at most 24 real MCP polls and stops starting polls after 60 seconds. EventSource reconnects for a fresh snapshot until a terminal state or an explicit unavailable event.
