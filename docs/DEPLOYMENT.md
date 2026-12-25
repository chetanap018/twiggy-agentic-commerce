# Vercel production runbook

**Unpublished.** CLI authentication and remaining account allowances are unverified. No billing changes. The authorized Neon development database contains profiles. A read-only check found database creation privileges and no database named twiggy_production. No production database has been created.

## Before publishing

Check personal, non-commercial eligibility and the [Hobby plan](https://vercel.com/docs/plans/hobby). Inspect the intended team's actual Usage dashboard, period, remaining builds, project slots, transfer, invocations, CPU and memory. Monthly included usage across the team includes 4 CPU hours, 360 GB-hours provisioned memory, one million function invocations, one million CDN requests, 100 GB fast data transfer and 10 GB fast origin transfer. Exhaustion can pause service for up to 30 days. No trials, paid overages or upgrades. Verify remaining Neon storage and compute and the chosen provider's free model, token and request quotas before proceeding. Recheck through January 31, 2027.

A chat can hold both proxy and API functions open. Budget additional public requests for MCP initialization, discovery, each tool call, possible extra approval and every tracking poll. A minute of tracking can add 24 tool calls plus setup, repeating on reconnect. Shared outbound IPs can reach MCP_RATE together. Verify production protection permits public API requests without a Vercel login, and test self-calls for throttling and redirects. Keep application bearer checks enabled. Do not send deployment bypass tokens or depend on localhost.

## Neon

Create an empty twiggy_production database from template0 on the authorized Neon infrastructure with a dedicated owner and restricted runtime role. Avoid cloning development accounts or sessions. Keep the matching direct MIGRATION_DATABASE_URL only on the operator machine. Export the paired pooled DATABASE_URL and direct URL privately, verify the database name and TLS, then run pnpm data:validate, pnpm db:migrate (including 0003_request_limits), pnpm db:seed once on the empty catalogue and pnpm db:verify with journal read access. Grant the runtime role access to the needed application tables and sequences including SELECT, INSERT, UPDATE and DELETE on request_limits. Never migrate at function startup or run tests on production.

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
- Review daily provider quota, memory, egress, cold start and response time after idle. Public testing, external SDK verification and monitoring remain outstanding.

Use SMOKE_ORIGIN set to the authorized backend HTTPS origin and run node --import tsx ops/smoke.ts for discovery through review. For a dedicated test-user run with explicit consent for one simulated order of at most ₹500, additionally set SMOKE_CONSENT=one-simulated-order-under-501. The second mode places, tracks, tests replay and cross-user denial, then cancels. SMOKE_MODE=auto exercises automatic negotiation. Each invocation creates two accounts. Use only for authorized tests.
