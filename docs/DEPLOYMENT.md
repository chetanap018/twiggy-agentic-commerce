# Vercel production runbook

## Verified December 25, 2026

The final public checks returned HTTP 200 for the web root and API health endpoint. An unauthenticated GET to /mcp returned HTTP 401 as expected.

[Live application](https://twiggy-genie-web-ten.vercel.app) · [API health](https://twiggy-genie-api-black.vercel.app/api/health) · [Streamable HTTP MCP](https://twiggy-genie-api-black.vercel.app/mcp)

Both projects use team chetan-f0a8 on Hobby, Node 22 and Fluid compute. The predeployment CLI check reported zero usage of all six allowances below. The project domains were assigned by Vercel. Sanitized local source deployments have no Git integration. The CLI can generate .env.local when linking. Verify exclusions before uploading. Both remote file manifests were checked for excluded files.

Production uses the separate twiggy_production database on the authorized free Neon project. It was created from template0 with zero users and zero catalogue rows before seeding. Verification matched 120 restaurants, 3,000 dishes, six cities, zero orphaned dishes and four migration hashes. Runtime connects through the pool with the restricted twiggy_runtime role. Do not use development profiles or credentials. Row locking for checkout requires UPDATE on at least one catalogue column. Production grants UPDATE(id) and installs BEFORE UPDATE triggers that reject runtime catalogue edits. Keep these protections when reprovisioning. Direct administrative credentials remain local.

The API uses Groq openai/gpt-oss-120b. The public POST /api/eval/token response had only a fresh token. Anonymous /mcp returned 401. Official MCP Inspector CLI 2.13.0 over HTTPS verified all 14 tools with input and output schemas. It searched, read a menu, added an item, checked the cart, previewed ₹343, rejected invalid consent, placed once and tracked the order. A replay and a second shopper's tracking attempt failed. History contained one order and cancellation succeeded.

Fresh Chrome contexts at 1360 and 390 CSS pixels exercised registration, Secure HttpOnly SameSite=Strict cookies, logout, login, profile budget changes and layout width. The desktop shopper selected a displayed dish by natural language. Two real Groq generations and six MCP calls reached a ₹343 preview in 2,390 ms of server turn time. The explicit approval placed once without further inference. The mobile shopper used browse, add and a deterministic quantity edit for ₹2,058. First approval produced no order. A separate extra approval placed it. Both passing checks observed empty carts after placement, 409 on stale approval, a single order, streamed NDJSON and two SSE events. The first mobile tracking check timed out after one event. A fresh run passed. Long-duration reconnect reliability remains a monitoring item.

A separate non-ordering browser request produced 35 real text deltas and matched a displayed name and price without changing the cart or order history. It did not establish the quality of Hinglish replies. Vercel usage after the initial checks was 679 function invocations, 769 CDN requests, 0.01 CPU hours, 0.39 GB-hours memory, 0.01 GB fast transfer and under 0.01 GB origin transfer. This is a dated usage snapshot, not a guarantee of availability.

On the initial mobile run, the order was already placed before tracking timed out. Reconcile order history on reconnect. Never retry a placement to test tracking.

## Reproduction and ongoing operations

The following instructions are for a new deployment or recovery. Do not reseed an existing target or recreate the live projects.

## Before publishing

Check personal, non-commercial eligibility and the [Hobby plan](https://vercel.com/docs/plans/hobby). Inspect the intended team's actual Usage dashboard, period, remaining builds, project slots, transfer, invocations, CPU and memory. Monthly included usage across the team includes 4 CPU hours, 360 GB-hours provisioned memory, one million function invocations, one million CDN requests, 100 GB fast data transfer and 10 GB fast origin transfer. Exhaustion can pause service for up to 30 days. No trials, paid overages or upgrades. Verify remaining Neon storage and compute and the chosen provider's free model, token and request quotas before proceeding. Recheck through January 31, 2027.

A chat can hold both proxy and API functions open. Budget additional public requests for MCP initialization, discovery, each tool call, possible extra approval and every tracking poll. A minute of tracking can add 24 tool calls plus setup, repeating on reconnect. Shared outbound IPs can reach MCP_RATE together. Verify production protection permits public API requests without a Vercel login, and test self-calls for throttling and redirects. Keep application bearer checks enabled. Do not send deployment bypass tokens or depend on localhost.

## Neon

Create an empty twiggy_production database from template0 on the authorized Neon infrastructure with a dedicated owner and restricted runtime role. Avoid cloning development accounts or sessions. Keep the matching direct MIGRATION_DATABASE_URL only on the operator machine. Export the paired pooled DATABASE_URL and direct URL privately, verify the database name and TLS, then run pnpm data:validate, pnpm db:migrate (including 0003_request_limits), pnpm db:seed once on the empty catalogue and pnpm db:verify with journal read access. Grant the runtime role access to the needed application tables and sequences including SELECT, INSERT, UPDATE and DELETE on request_limits. Apply the catalogue lock permissions described above. Revoke INSERT, DELETE and unrestricted UPDATE on both catalogue tables for the runtime role. Never migrate at function startup or run tests on production.

## Projects and settings

Use Node 22, pnpm 10.33.2, Fluid compute, and include source outside each Root Directory for shared workspace imports. Set both regions near Neon. Reserve stable HTTPS production domains first. Check [Express support](https://vercel.com/docs/frameworks/backend/express), [monorepo roots](https://vercel.com/docs/monorepos) and [function duration](https://vercel.com/docs/functions/configuring-functions/duration).

| Project | Root Directory | Runtime |
| --- | --- | --- |
| twiggy-genie-api | apps/server | Express preset, default export src/app.ts, Fluid Hobby default 300 seconds |
| twiggy-genie-web | apps/web | Next.js preset, webpack build, Node proxy maxDuration 180 seconds |

Each root has vercel.json. Leave framework output defaults. Enable Vercel system environment variables including VERCEL=1. Use production-scoped server variables only. Never expose secrets through NEXT_PUBLIC_, browser code, build logs or uploads.

- Both projects need WEB_ORIGIN and API_ORIGIN as distinct exact HTTPS origins without trailing slashes and the same random PROXY_SECRET (at least 32 random characters). Generate it privately and mark it sensitive. The proxy forwards only a validated session and authenticated client IP to the fixed upstream.
- API only needs pooled DATABASE_URL, DB_POOL_MAX=5, MCP_HOSTS equal to the API hostname, MCP_ENDPOINT equal to API_ORIGIN followed by /mcp, MCP_TIMEOUT_MS=10000 and GENIE_TIMEOUT_MS=95000. MCP_ORIGINS defaults to WEB_ORIGIN. Add only exact trusted HTTPS Inspector origins when required. Originless native clients still require a bearer. Keep NODE_ENV production. Never set TEST_DATABASE_URL or the migration credential on Vercel.
- On the API choose AI_PROVIDER=google with AI_MODEL=gemini-3.6-flash and GOOGLE_GENERATIVE_AI_API_KEY, or AI_PROVIDER=groq with an explicitly available streaming tool-capable AI_MODEL and GROQ_API_KEY. Keep only the chosen key. Confirm free availability first. The Google daily backoff is instance-local. Shared chat limits are independent of provider quotas.

## Local source deployment

Run pnpm deploy:stage from the original workspace. Inspect the fresh ignored .deploy-* tree. Each child is a sanitized monorepo root. Check its .vercelignore, file names and contents. Reject credentials, symlinks, .env files, Git metadata, logs, raw datasets, database files and build output. Keep local build checks in a separate copy. Do not reuse linked or previously built copies.

With an authenticated [Vercel CLI](https://vercel.com/docs/cli/deploy), enter the staged twiggy-genie-api directory, run vercel link --project twiggy-genie-api --scope TEAM and verify the team, project ID and project root. Replace TEAM with the verified Hobby slug. Run vercel deploy --prod --scope TEAM from that staged monorepo root. Check health, token issuance and authenticated MCP before repeating from the staged twiggy-genie-web directory with --project twiggy-genie-web at link time. No Git integration or commit is required. Roll back each project to its last compatible deployment if needed. Preserve database state.

## HTTPS acceptance

Use an independent MCP Inspector over Streamable HTTP with the public API /mcp URL and a fresh bearer. Verify initialization, discovery and a real tool call. An SDK smoke test alone does not establish Inspector connectivity. Test a genuine natural-language order through preview, explicit approval and replay denial with a free provider. Record actual URLs, statuses and sanitized evidence.


- GET /api/health then verify unauthenticated MCP rejection. Run the README client from an independent machine with the HTTPS backend substituted. Obtain two fresh users. Inspect all 14 input/output schemas and verify separate carts. Select an open venue and eligible dish, add, view, preview, try a bogus confirmation, then explicitly consent for the test user. Place once, reject replay, track and cancel if eligible. Confirm the other credential cannot track. Save only revision, version, status and counts.
- In fresh desktop and mobile contexts register, sign out, sign in, set preferences, inspect host-only Secure HttpOnly Strict cookies and no-store responses. Browse and chat, observe progressive activity, modify quantity, verify preview invalidation, approve and follow SSE through a reconnect. Check credentials privately, revoke, verify rejection and test voice fallback. Check logs for redaction.
- Review daily provider quota, memory, egress, cold start and response time after idle. Check each release independently and monitor availability through judging.

Use SMOKE_ORIGIN set to the authorized backend HTTPS origin and run node --import tsx ops/smoke.ts for discovery through review. For a dedicated test-user run with explicit consent for one simulated order of at most ₹500, additionally set SMOKE_CONSENT=one-simulated-order-under-501. The second mode places, tracks, tests replay and cross-user denial, then cancels. SMOKE_MODE=auto exercises automatic negotiation. Each invocation creates two accounts. Use only for authorized tests.
