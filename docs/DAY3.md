# Day 3 · Authenticated commerce over MCP

Local report for 23 December 2026, starting at 003a73c on main. The official stable @modelcontextprotocol/server and @modelcontextprotocol/client 2.6.0 and @modelcontextprotocol/node 2.1.3 work with Node 22.20.0, TypeScript 5.9 and Zod 4.6.7. The existing Express router supplies access controls. The [official factory](https://github.com/modelcontextprotocol/typescript-sdk/blob/main/docs/serving/http.md) and toNodeHandler serve both [legacy initialization](https://github.com/modelcontextprotocol/typescript-sdk/blob/main/docs/serving/legacy-clients.md) and discovery. PostgreSQL persists the state, so clients can reach different workers without session affinity. See [diagrams](../ARCHITECTURE.md#day-3-request-isolation-and-shared-transactions).

## Contracts

Each row shows an example argument object. Use IDs returned by your own previous calls. The synthetic examples illustrate types. Tool listing provides the complete schemas.

| Tool | Native arguments | Success |
|---|---|---|
| search_restaurants | `{"diet":"veg","is_open":true,"allergens":["peanut"],"quantity":1,"limit":5}` | Restaurant page with matching_count and up to five eligible dishes each |
| get_menu | `{"restaurant_id":"R901","max_price":300}` | Restaurant metadata and dish page |
| add_to_cart | `{"dish_id":"D9001","quantity":1,"restrictions":{"diet":"veg","budget":400}}` | Updated cart, increment defaults to one |
| view_cart | `{}` | Empty or populated cart |
| preview_order | `{}` | Cart snapshot, confirmation_id, expires_at, total, ETA, approval_status, requires_extra_confirmation and next_action |
| place_order | `{"confirmation_id":"<43-character key>"}` | order_id, status and total |
| track_order | `{"order_id":"<UUID>"}` | Historical items, restaurant, total, placement time, ETA, status history, progress and cancellability |
| cancel_order | `{"order_id":"<UUID>"}` | Tracking with CANCELLED status if still cancellable |
| update_cart_item | `{"dish_id":"D9001","quantity":2}` | Cart after absolute quantity change |
| remove_from_cart | `{"dish_id":"D9001"}` | Cart after removal |
| replace_cart_item | `{"old_dish_id":"D9001","dish_id":"D9004","quantity":1}` | Atomically replaced cart |
| clear_cart | `{}` | Empty cart after discarding all items |
| switch_restaurant | `{"dish_id":"D9001","quantity":1}` | New cart replacing previous contents |

Quantities range from 1 to 50. Add, update, switch and replace accept optional restrictions with diet, allergens and budget. Cart results include IDs, versions, line prices and totals, restrictions, budgets, ETA and eligibility. Empty carts use null identifiers and ETA, zero total and empty items. Cart tools omit delivery details. Preview includes private delivery data for the approving user.

Search and menu accept city, cuisine, restaurant_name, dish_name, q (substring across names and cuisine), diet, allergens, jain_friendly, is_open, max_price, min_rating (dish), spice_level, min_spice_level, max_spice_level, max_eta (minutes), quantity, budget, page and limit. Bounds are inclusive. Default page 1, limit 10, maximum 50. Stable restaurant then dish ID order. Open by default. Closed discovery with is_open false grants no ordering permission. Closed menus fail explicitly. A known open restaurant can have zero matches. Diet intersects with the profile. Nonveg permits all categories, eggetarian excludes meat, veg excludes eggs too, Jain also requires the flag. Allergen exclusions accumulate. Use canonical MCP values peanut, tree_nut, dairy, gluten, soy, egg and shellfish. REST retains alias normalization.

Prices are whole INR. max_price caps one unit. Quantity times price must fit both the search budget and profile ceiling. Search evaluates each proposal independently. Cart and checkout enforce the entire total including existing items and tighter persisted restrictions.

Example result excerpts from the synthetic flow and illustrative IDs follow.

```json
{"dish_id":"D9001","name":"Quiet millet","price":300,"veg_type":"veg","jain_friendly":true,"spice_level":0,"allergens":[],"rating":4.5,"prep_minutes":15,"estimated_delivery_minutes":15}
```
```json
{"order_id":"e2060150-0458-443c-a5af-87399b7af201","status":"PLACED","total":300}
```
```json
{"isError":true,"content":[{"type":"text","text":"{\"code\":\"CONFIRMATION_ALREADY_USED\",\"request_id\":\"e2060150-0458-443c-a5af-87399b7af202\"}"}]}
```

HTTP 401 challenges invalid bearer credentials. Host or Origin rejection yields 403. The SDK handles invalid envelopes, missing tools and argument errors. Expected commerce failures include safe JSON codes and optional numeric or boolean details. Unexpected handler failures use INTERNAL_ERROR. Never retry a mutation blindly after a timeout. Check the cart or REST order history first.

## Credentials and deployment

Use the [README example](../README.md#evaluators-and-external-clients) for evaluation. Registered users use the sid cookie and exact WEB_ORIGIN. POST /api/auth/mcp-tokens with JSON {} returns token once. GET the same path for 100 records per page, newest first (use ?page=2 for the next page), with id, created_at, expires_at and revoked_at. DELETE /api/auth/mcp-tokens/:id with JSON {} revokes an owned token. Ten issuance attempts per account per hour per process. Reuses 32 random bytes, base64url encoding, SHA-256 digest storage and TOKEN_HOURS (24 by default). No OAuth server.

Use HTTPS in production. Set BIND_HOST explicitly on the platform, MCP_HOSTS to comma-separated lowercase hostnames without ports, MCP_ORIGINS to exact comma-separated origins and MCP_ENDPOINT to a trusted URL. Loopback is the local default. No forwarded host trust. Configure proxy trust and a shared rate limiter before horizontal scaling. MCP_RATE defaults to 300 requests per IP per minute, MCP_BYTES to 32768 and MCP_TIMEOUT_MS to 10000. OPTIONS returns no data. Authenticated GET and DELETE return 405. Catalogue scans remain in memory per query. No public deployment or browser approval UI yet.

## Local verification

The official client ran the full flow twice, asserting 2025-11-25 and 2026-07-28 respectively, including tracking and replay. Reproduce with `pnpm test:integration -t MCP` using the dedicated test database. The existing CI invocation includes these cases without private data.

[Inspector](https://github.com/modelcontextprotocol/inspector) CLI 2.13.0 on separate Node 24.24.0 negotiated 2025-11-25 as observed on HTTP requests. The commands below reconstruct the executed arguments with temporary credentials replaced by variables. Use a disposable account. The local run used an isolated fixture listener on port 4000. Choose IDs from the actual results. Keep preview output private.

```sh
mcp-inspector --cli --help
mcp-inspector --cli -V
inspect_twiggy() {
  mcp-inspector --cli http://127.0.0.1:4000/mcp --transport http "$@" --header "Authorization: Bearer $TOKEN"
}
inspect_twiggy --method tools/list
inspect_twiggy --method tools/call --tool-name search_restaurants
inspect_twiggy --method tools/call --tool-name get_menu --tool-arg restaurant_id=R901
inspect_twiggy --method tools/call --tool-name add_to_cart --tool-arg dish_id=D9001
inspect_twiggy --method tools/call --tool-name view_cart
inspect_twiggy --method tools/call --tool-name place_order --tool-arg confirmation_id=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
inspect_twiggy --method tools/call --tool-name preview_order
# Only after approving the preview
inspect_twiggy --method tools/call --tool-name place_order --tool-arg confirmation_id="$CONFIRMATION"
```

Inspector returned 13 tools with both schemas, a ₹300 cart, isError for the bogus key and PLACED for the valid one. The SDK and Inspector ran locally. No claims about other clients or hosted CI.

Baseline 12 unit and 29 integration tests passed. Final 12 unit and 35 integration tests passed, including 35 in a separate TEST_UPGRADE=1 run. The six new cases cover protocol flows, transport rejection, catalogue and cart policy, isolation and concurrent checkout, and registered credentials with browser approval. One REST and two MCP attempts produced one order. Frozen install, dataset validation, lint, typecheck, build and diff checks passed. Built API health check and SIGTERM exited cleanly with code 0. Neon readback returned 120 restaurants and 3000 dishes. No migration or reseed.

Changes span apps/server/src/mcp/{client,contracts,tools,transport}.ts, app.ts, server.ts, packages/db/auth.ts, tests/integration.test.ts, package.json, pnpm-lock.yaml, .env.example, README, ARCHITECTURE, AGENTS, PROJECT_STATUS and docs/{DAY3,REVIEW,AI_USAGE}.md.

## Day 4 handoff

Resolve the browser session in trusted code. Use a scoped server-side bearer credential for connect(), close it in finally and revoke temporary credentials when done. Never let the model choose an endpoint, read tokens, see raw preview keys or authorize actions. Keep the exact snapshot, expiry and key bound to owner and conversation. Show the customer the preview, wait for a subsequent affirmative response and verify the binding before calling place_order. Require browser approval above ₹2000. Gate destructive edits separately. Treat all retrieved text as untrusted.

Suggested commits cover SDK dependencies and browser credentials, transport and typed tools, client and adversarial tests, then evaluator documentation and evidence.

## Fifteen walkthrough questions

1. **What does MCP standardize?** Discovery, capabilities, typed calls and results across clients.
2. **What carries the messages?** Streamable HTTP at /mcp, with JSON or event-stream responses negotiated by the SDK.
3. **Why stateless?** Durable cart and order state already lives in PostgreSQL.
4. **How do old clients connect?** The SDK serves initialization alongside newer discovery.
5. **How is identity established?** Each request checks an opaque bearer digest, expiry and revocation.
6. **Who authorizes access?** Commerce queries scope resources to the authenticated owner.
7. **Can identical RPC IDs mix users?** Each request closes over its own profile and response.
8. **Why separate REST and MCP schemas?** URL parameters arrive as strings while JSON preserves native types.
9. **Why validate output?** Clients can depend on the shape and projections exclude private fields.
10. **Where are policies enforced?** Both adapters reuse the same domain functions and locking transactions.
11. **Can a description change a budget?** Descriptions never reach tools and free text has no policy authority.
12. **Does a preview prove consent?** It binds a snapshot. The external client must obtain consent.
13. **What stops replay?** Atomic consumption under lock with a database-clock expiry check.
14. **How are failures distinguished?** HTTP gates access, SDK errors address protocol issues, and isError carries business refusals.
15. **How was interoperability demonstrated?** An independent Inspector process and official SDK client ordered through real loopback HTTP.

## Pre-publication verification

The [coverage matrix and risk review](REVIEW.md#day-3-publication-review) record the additional assertions. The second Inspector verification used the same commands above under an isolated Node 24.24.0 installation with CLI 2.13.0, loopback port 4000 and a fresh synthetic evaluation account. Observed protocol header 2025-11-25, 13 object output schemas, one required field each for get_menu, add_to_cart, place_order, track_order and cancel_order, and zero for search_restaurants, view_cart and preview_order. The invalid key returned isError and the approved preview returned PLACED. No credentials or raw previews are retained in this report.

For a registered client, sign in, issue the credential from the trusted web origin, copy it directly to the client's secret store and configure the Authorization bearer header. Never put it in a URL, prompt or repository. After expiry (default 24 hours) issue a replacement. Revoke the old ID when rotating or disconnecting. The REST workflow is available today. A browser management screen remains future work.
