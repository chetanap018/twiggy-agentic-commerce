# Architecture

Solid paths exist today. Dashed paths are planned.

```mermaid
flowchart LR
  Next --> REST
  REST --> Commerce
  Commerce --> Drizzle --> PostgreSQL
  Genie -.-> Orchestrator -.-> MCP
  External -.-> MCP
  MCP -.-> Commerce
```

A modular monolith keeps policy in one server process. Root pnpm dependencies share one toolchain and one Drizzle instance. Internal imports use source paths so server compilation emits a single tree. Next currently links to REST. Future Vercel web and persistent Railway API should share a site via custom domains for strict cookies. Configure the exact allowed web origin, TLS, trusted proxy and a shared limiter before scaling. Neon or local PostgreSQL provides durable state.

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

The API verifies that the database responds and that two representative tables are readable before listening. Health is a liveness check after startup. Each process uses up to five pg connections by default. Shutdown stops new requests, drains active requests and closes the pool. A transaction uses a single checked-out connection. Use the direct endpoint for schema changes and tests. The application can use the Neon pooled endpoint without relying on session state.

REST uses the supplied Authorization header first. Only its absence permits web-cookie lookup. Public catalogue browsing is anonymous when no credential was supplied. An invalid credential returns 401. Future MCP handlers must call authenticateBearer, reject null and never accept cookies. No MCP HTTP route or AI response contract exists yet. Both sides of the catalogue join project explicit fields. Omit unneeded text again when designing the tool schemas. Policy decisions never read free-text descriptions or the validator's outlier report.

## Schema invariants after migration 0001

The composite keys link (cart, owner, restaurant) to a preview and (preview, owner, restaurant, total) to an order. Items must reference a dish from the same restaurant as their parent. Unique targets add index writes but protect consistency for every writer. The database rejects nonpositive versions, consumption outside the validity interval, edits to bound preview fields, changes to order identity and address, and updates or deletes to existing line snapshots. Migration-only triggers are part of the design. Drizzle-generated metadata alone cannot reproduce them.

Cart lines and messages use cascade deletion with their parent. Other references normally block deletion. Day 2 must restrict insertion of new order lines, enforce the exact snapshot contents and consent, compare live versions and totals, reject stale or invalid previews, and serialize cancellation and simulator transitions. No database check alone proves human approval. Unique events prevent duplicate statuses, not illegal transition order. Never send the server an owner ID to select a different user's data.

## Day 2 checkout

See the [commerce decision record](docs/DAY2.md) for transaction boundaries, diagrams and API contracts. The profile lock serializes each owner's cart writes. Placement locks the matching confirmation before rebuilding the cart and checking wall-clock expiry. Order reads reconcile persisted events under an order lock. No background worker runs.
