# Twiggy Genie

India AI Open 2026 · Round 2 · AI Engineer Build track

## Day 5 local milestone

Twiggy Genie is a simulated food ordering assistant. Next.js proxies authenticated browser requests to Express. Genie uses Google Gemini or Groq through the AI SDK and an owner-scoped Streamable HTTP MCP client. Shared PostgreSQL transactions enforce commerce policy. See [architecture](ARCHITECTURE.md), [14 tool contracts](docs/DAY3.md) including [recent order memory](docs/DAY4.md), [security review](docs/REVIEW.md) and [AI assistance](docs/AI_USAGE.md).

**Not deployed or ready to submit.** A real Gemini turn on an isolated synthetic catalogue produced a ₹280 preview in 55.032 seconds. A separate test shopper action placed one order in 111 ms. The official catalogue run completed only one clarification before free quota ran out.

| Official run first | Observed |
|---|---|
| Supplied / attempted / completed / passed | 40 / 5 / 1 / 1 |
| Failures / unrun | Three timeouts, one daily quota failure / 35 unrun |
| Success by intended / attempted / completed | 2.5% / 20% / 100% |
| Observed constraint violations | 0/5 attempts, insufficient evidence of general compliance |
| Mean tools / elapsed time across all attempts, including failures | 2.4 / 93.792 seconds |
| Known input / output tokens | 23,719 / 566, partial |
| Estimated paid equivalent | $0.01991175 partial, free quota only |

Local verification passed 19 unit, 77 integration and one Playwright test. The same 77 passed the upgrade run. No hosted Day 5 CI was triggered. Use the setup below with a dedicated test database. The selected provider is Google gemini-3.6-flash. Groq is configurable but has no live benchmark. Only one official case completed in 91.386 seconds, below the required 25 cases. Neon development matches migrations 0000–0002. The strict pnpm db:verify check will report migration drift until 0003 is applied separately. Local LAN development is opt-in via DEV_LAN_HOSTS in apps/web/.env.development.local. Use only trusted networks with synthetic accounts. Use pnpm eval:check then pnpm eval:preflight. See [evaluation commands and methodology](docs/EVALUATIONS.md) before using pnpm eval:smoke or pnpm eval:run. EVAL_RUN=first pnpm eval:report reads the private local baseline. No generated requests run in CI.

[Day 5 handoff](docs/DAY5.md) · [Deployment and smoke tests](docs/DEPLOYMENT.md) · [58 walkthrough questions](docs/WALKTHROUGH.md) · [Readiness](docs/SUBMISSION.md)

## Day 4 development milestone (historical)

Use Node 22 and pnpm 10.33.2. With the existing database configured, run `pnpm install --frozen-lockfile` then `pnpm dev`. Visit [Twiggy Genie](http://localhost:3000) using the exact WEB_ORIGIN. Create an account, set the address and preferences, then ask Genie or use Browse dishes. Review the exact cart before confirming. Orders over ₹2,000 require another approval. Delivery is simulated.

For chat set AI_PROVIDER=google and GOOGLE_GENERATIVE_AI_API_KEY, or AI_PROVIDER=groq, GROQ_API_KEY and a tool-capable AI_MODEL privately in the root .env. Without it, the live menu, cart, browser checkout, tracking and credential management still work. Keep Next's API_ORIGIN and WEB_ORIGIN in the server environment if overriding the defaults. MCP_ENDPOINT points to the Express server. No Day 4 migration or seed is needed for an existing Day 3 database.

Optional dictation fills the editable draft. Listen plays a completed reply with Auto, English or Hindi voice selection where supported. Stop or mute playback at any time. Only the approval buttons authorize checkout.

See the [Day 4 walkthrough and 77 passing automated checks](docs/DAY4.md) and [live Gemini results](docs/DAY4.md#live-gemini-verification). Real streaming and search worked. Provider availability and daily quota blocked complete checkout verification. Physical voice testing remains outstanding. The authenticated MCP endpoint offers 14 tools including recent_orders. Official evaluations and deployment are pending.

## Evaluators and external clients

Start the API with `pnpm dev` after database setup. POST JSON to `/api/eval/token` for a fresh isolated user. Configure Streamable HTTP at `http://127.0.0.1:4000/mcp` with `Authorization: Bearer <token>` on every request. The official SDK example below lists tools and searches with native JSON values.

```sh
node --import tsx --input-type=module <<'JS'
import {connect} from "./apps/server/src/mcp/client.ts"
const base="http://127.0.0.1:4000"
const response=await fetch(base+"/api/eval/token",{
  method:"POST",headers:{"Content-Type":"application/json"},
  body:JSON.stringify({diet:"veg",allergens:["peanut"],city:"Bengaluru",budget:500})
})
if(!response.ok)throw Error("Evaluation token unavailable")
const client=await connect((await response.json()).token,base+"/mcp")
try {
  console.log(client.version,client.tools.map(t=>t.name))
  console.log(await client.call("search_restaurants",{is_open:true,max_price:300,limit:2}))
} finally {await client.close()}
JS
```

Use a returned restaurant_id with get_menu, then pass an eligible dish_id and integer quantity to add_to_cart. Check view_cart and preview_order with `{}`. Obtain explicit approval before place_order with `{"confirmation_id":"<preview key>"}`. Keys expire after five minutes and work once. Re-preview after changes. Above ₹2,000 the same account also needs independent browser approval. Evaluation users cannot grant it. Use order_id for track_order or cancel_order.

Success includes structuredContent and JSON text. Business failures set isError and carry JSON text with code, request_id and optional details. A 401 requires valid credentials. For Inspector use Node 24.24.0 and `npx --yes @modelcontextprotocol/inspector@2.13.0 --cli http://127.0.0.1:4000/mcp --transport http --method tools/list --header "Authorization: Bearer $TOKEN"` with a temporary local token. Avoid shared machines because CLI arguments can be visible to other processes. See [all tool contracts, CLI calls and results](docs/DAY3.md).

## Day 2 release

Day 2 had 27 REST endpoints and a local suite of 41 tests (12 unit and 29 PostgreSQL integration cases). Tracking reconciles elapsed transitions on access. External clients must obtain consent before placement. Above ₹2,000 a separate browser-session approval with the configured origin is required. Bearer-only users cannot grant that approval. See the [review and future MCP handoff](docs/REVIEW.md#independent-day-2-review).

## Verified Day 1 scope

| Capability | Implementation |
| --- | --- |
| Accounts | Registration, login, revocable sessions and versioned profiles |
| Evaluation | Public POST `/api/eval/token` creates a fresh passwordless user and bearer credential |
| Discovery | Restaurant, menu and dish endpoints with combined dietary, allergen, price and ETA filters |
| Storage | Drizzle migrations, transactional catalogue seeding and PostgreSQL constraints |

The final read-only Neon check matched all 15 public application tables to the Drizzle schema and counted 120 restaurants and 3,000 dishes. Lint, strict type checking, 8 unit tests, 17 PostgreSQL integration tests and the production build passed locally. The integration suite used a separate database and synthetic records. These checks do not measure agent performance.

See [architecture](ARCHITECTURE.md), [status](PROJECT_STATUS.md), [walkthrough](docs/REVIEW.md), [CI runs](https://github.com/chetanap018/twiggy-agentic-commerce/actions) and [AI usage](docs/AI_USAGE.md).

## Getting started

Use Node 22.20+ and pnpm 10.33.2. Run commands from the repository root.

```sh
pnpm install --frozen-lockfile
```

For an already configured and seeded development database, run `pnpm dev`. Open [the web app](http://localhost:3000) or [the API health endpoint](http://localhost:4000/api/health). To initialize a new database, follow the catalogue and database steps below.

### Official catalogue

Download the Twiggy Genie v1 archive from the competition portal. Extract it outside the repository and set `CATALOGUE_DIR` to the extracted folder containing the six files.

```sh
mkdir -p data/raw
cp "${CATALOGUE_DIR:?Set CATALOGUE_DIR first}"/{README.md,restaurants.json,restaurants.csv,dishes.json,dishes.csv,intents.json} data/raw/
pnpm data:validate
```

Validation expects 120 restaurants, 25 dishes each, six cities, 40 intents, nine closed venues, eight description outliers and 430 zero-spice dishes. Seeding reads only the two catalogue JSON files. Keep all six files private. Public tests use synthetic fixtures and require no download.

### Neon development

1. Create a private configuration file with `(umask 077; set -C; cat .env.example > .env)` if one does not already exist. Edit it locally. Keep secrets out of shell history, chat and Git.
2. In the [Neon Console](https://console.neon.tech/) select a dedicated development project, branch, database and role. Keep production separate.
3. Choose **Connect** and enable pooling. Copy the URI into `DATABASE_URL`. Disable pooling for the same selection and put the direct URI in `MIGRATION_DATABASE_URL`. Preserve the TLS parameters. See [Neon connections](https://neon.com/docs/connect/connect-from-any-app) and [pooling](https://neon.com/docs/connect/connection-pooling).
4. For tests, create a [role](https://neon.com/docs/manage/roles) and [database](https://neon.com/docs/manage/databases) both named `twiggy_test` in a dedicated test project or local PostgreSQL instance. Make that role the database owner. Put its direct URI into `TEST_DATABASE_URL`. Never use a shared development or production database for tests.
5. Set `DB_SSL=require`, `DB_POOL_MAX=5`, `WEB_ORIGIN=http://localhost:3000` and `PORT=4000`. Keep the provider's TLS parameters. Run the following commands.

```sh
chmod 600 .env
pnpm data:validate
pnpm db:migrate
pnpm db:seed
pnpm test:integration
pnpm dev
```

A single direct development URI also works with an empty migration variable. The CLI rejects a pooled migration target, mismatched host or database and the reserved test name. Both migration and seed use the direct connection. Remote connections verify certificates. `DB_SSL=auto` selects TLS for remote hosts and honors local sslmode. Only loopback allows disabling TLS. Supported URL parameters are sslmode, channel_binding and application_name. Tests determine TLS independently from their own URL. See [node-postgres SSL configuration](https://node-postgres.com/features/ssl).

## Vercel production plan

Use two projects from this workspace. **twiggy-genie-web** runs Next.js and streams selected same-origin browser requests to **twiggy-genie-api**, the Node.js Express function. Evaluators call POST /api/eval/token on the API origin. External clients and Genie use its public /mcp URL with bearer authentication. Both REST and MCP use the same Neon PostgreSQL transactions.

Follow the [deployment runbook](docs/DEPLOYMENT.md) for free-tier checks, a clean Neon database, migration 0003, protected settings and sanitized CLI deployments. Run pnpm deploy:stage locally. Never upload this working directory. Neither production URL has been verified.

### Local PostgreSQL

For an existing local PostgreSQL instance, set `DB_SSL=auto` and use a direct development URI. The optional `pnpm db:up` and `pnpm db:down` helpers require an independently provisioned runtime and cluster under the ignored `.local-postgres/` directory. They are unnecessary for Neon. Use Docker Compose below for a new local instance.

### Docker alternative for a new checkout

For a new volume only, run in zsh with Docker Desktop running and tracing disabled. This creates separate application and test credentials and refuses to overwrite .env.

```sh
(
  set -euC
  umask 077
  pw=$(openssl rand -hex 24)
  testpw=$(openssl rand -hex 24)
  {
    printf 'POSTGRES_PASSWORD=%s\n' "$pw"
    printf 'DATABASE_URL=%s\n' "postgres://postgres:${pw}@127.0.0.1:5432/twiggy"
    printf 'TEST_DATABASE_URL=%s\n' "postgres://twiggy_test:${testpw}@127.0.0.1:5432/twiggy_test"
  } > .env
  docker compose up -d --wait
  printf "CREATE ROLE twiggy_test LOGIN PASSWORD '%s'; CREATE DATABASE twiggy_test OWNER twiggy_test;\n" "$testpw" |
    docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U postgres -d twiggy
)
pnpm db:migrate
pnpm db:seed
pnpm dev
```

### Verification

Run `pnpm db:generate` after schema changes and review SQL before migrating. The ownership migration backfills restaurant IDs and aborts on inconsistent historical ownership. Preserve manual trigger definitions when reviewing future generated migrations.

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm test:integration
TEST_UPGRADE=1 pnpm test:integration
pnpm build
pnpm test:browser
```

Integration tests require a dedicated database and login both named twiggy_test. They confirm the server identity before writing, create a random schema, run migrations and fixtures there and remove only that schema. An interrupted process can leave its schema behind. CI supplies a disposable PostgreSQL 17 container. The browser case uses Chrome and the built Next application. Official validation is a separate explicit check. Format with `pnpm exec prettier --write apps packages tests`.

## Smoke test in a second zsh terminal

Use a development database for these requests. They create accounts. The cookie file is private. The bearer token goes to curl over stdin. Leave shell tracing disabled.

```sh
base=http://localhost:4000/api
jar=$(mktemp)
email="$(uuidgen)@example.org"
password=$(openssl rand -hex 16)
login=$(printf '{"email":"%s","password":"%s"}' "$email" "$password")
printf '{"email":"%s","password":"%s","diet":"veg","city":"Pune","allergens":[]}' "$email" "$password" | curl -sS -c "$jar" --json @- "$base/auth/register"
curl -sS -b "$jar" "$base/auth/me"
curl -sS -b "$jar" -X PATCH --json '{"diet":"eggetarian","budget":450}' "$base/profile"
curl -sS -b "$jar" -X POST "$base/auth/logout"
printf %s "$login" | curl -sS -c "$jar" --json @- "$base/auth/login"
curl -sS -b "$jar" "$base/profile"
curl -sS -b "$jar" -X POST "$base/auth/logout"
rm "$jar"
unset password login
curl -sS "$base/health"
curl -sS "$base/restaurants?city=Bengaluru&is_open=true&limit=2"
curl -sS "$base/restaurants/R001"
curl -sS "$base/restaurants/R001/menu?limit=2"
curl -sS "$base/dishes/D0001"
curl -fsS --json '{"diet":"veg","city":"Bengaluru","allergens":["peanut"]}' "$base/eval/token" |
node -e 'let s="";process.stdin.on("data",c=>s+=c).on("end",()=>console.log("Authorization: Bearer "+JSON.parse(s).token))' |
curl -sS -H @- "$base/search?diet=veg&max_price=350&max_eta=60&is_open=true&limit=2"
```

Lists return items, total, page and limit. Query keys include city, cuisine, restaurant_name, dish_name, q (substring across names and cuisine), diet, jain_friendly, allergens (comma-separated exclusions), max_price, min_rating (restaurant for grouped results, dish otherwise), spice_level (0–5), max_eta, is_open, page (1–10000) and limit (1–100). Closed venues remain browsable. Prices and budgets are integer rupees. Search price is per unit. Default budget is ₹500 and applies at checkout. The catalogue only reports listed allergens. It cannot guarantee medical safety.

Errors use `{"error":{"code":"INVALID_INPUT","request_id":"..."}}`. Look up X-Request-ID in server logs. Health checks process liveness only.
