<h1 align="center"><img src="docs/assets/twiggy-logo.webp" width="320" alt="Twiggy Genie"></h1>
<p align="center">
  <strong>Good food, just ask.</strong><br>
  An AI food ordering assistant built around authenticated MCP tools.<br>
  <sub>India AI Open 2026 · Round 2 · AI Engineer Build</sub>
</p>
<p align="center">
  <a href="https://twiggy-genie-web-ten.vercel.app"><strong>Try Genie</strong></a> ·
  <a href="https://twiggy-genie-api-black.vercel.app/api/health">API health</a> ·
  <a href="https://twiggy-genie-api-black.vercel.app/mcp">Public MCP</a> ·
  <a href="ARCHITECTURE.md">Architecture</a> ·
  <a href="docs/EVALUATIONS.md">Evaluation results</a>
</p>
<p align="center">
  <a href="https://github.com/chetanap018/twiggy-agentic-commerce/actions/workflows/ci.yml"><img src="https://github.com/chetanap018/twiggy-agentic-commerce/actions/workflows/ci.yml/badge.svg?branch=main" alt="GitHub Actions on main"></a>
  <a href="https://github.com/chetanap018/twiggy-agentic-commerce/actions/runs/51826308391"><img src="https://img.shields.io/badge/tests-100-38704a" alt="100 distinct automated tests"></a>
  <img src="https://img.shields.io/badge/TypeScript-5-315984" alt="TypeScript 5">
  <a href="#evaluators-and-external-clients"><img src="https://img.shields.io/badge/MCP-14%20tools-b9421d" alt="14 MCP tools"></a>
</p>

Ask for a vegetarian lunch under ₹700. Pick a dish, then ask for a second serving. Genie checks the menu and shows the updated total alongside the conversation. **You decide whether to place the order.** All orders and deliveries are simulated.

![Genie searches for a vegetarian millet bowl, shows its tool calls and adds a ₹300 dish from Paper Kite to the desktop cart](docs/assets/screenshots/genie-desktop.webp)

<p align="center"><strong>120</strong> restaurants · <strong>3,000</strong> dishes · <strong>6</strong> cities · <strong>14</strong> MCP tools · <strong>113</strong> local tests</p>

## Reviewer test login

1. Open [Twiggy Genie](https://twiggy-genie-web-ten.vercel.app) in a private window and select **New here? Create account**. Each reviewer creates an isolated account. No shared credentials are needed.
2. Use a unique test email, a new password of 10–128 characters and a fictional address such as `Test street`. Keep Bengaluru, Vegetarian and the ₹500 budget. Select **Create account**.
3. Select **Sign out**, then **Sign in** with the same credentials. On mobile, open the navigation menu first.
4. Choose **Browse dishes → Show available dishes**. Add an eligible dish within budget and select **Review order**. Stop at the preview to avoid placing a simulated order.

**Feature status.** Web chat, manual checkout, tracking and the authenticated MCP service are live. Chat depends on free provider quota. The menu path works without inference. See the [verification limits](docs/READINESS.md) and [AI usage log](docs/AI_USAGE.md). External reviewers can use the [evaluation token flow](#evaluators-and-external-clients) without a browser account.

## From cart to delivery

| Review the exact order | Follow the simulation |
| --- | --- |
| ![Two portions, a ₹600 total, 15-minute estimate and confirmation button](docs/assets/screenshots/order-preview.webp) | ![The same ₹600 order progresses from placed to accepted](docs/assets/screenshots/live-tracking.webp) |
| Changing quantity updates the total. The preview expires in five minutes. | The timeline records placement, acceptance, preparation, dispatch and delivery. |

<p align="center">
  <img src="docs/assets/screenshots/mobile-chat.webp" width="32%" alt="Mobile chat showing search, menu and cart calls for Quiet millet">
  <img src="docs/assets/screenshots/mobile-cart.webp" width="32%" alt="Mobile cart drawer with quantity controls, budget and review action">
  <br><em>On mobile, open the cart from the conversation to adjust quantities and review the total.</em>
</p>

<details>
<summary><strong>Sign-in, preferences and MCP connection settings</strong></summary>

| Sign in | Set dietary restrictions and budget |
| --- | --- |
| ![Welcome page with sign-in and registration options](docs/assets/screenshots/sign-in.webp) | ![Registration with city, diet, budget and allergen choices](docs/assets/screenshots/register.webp) |

<p align="center"><img src="docs/assets/screenshots/mcp-connection.webp" width="390" alt="Local MCP settings before credential generation"></p>

The settings panel shows the local test endpoint. Use the [production connection instructions](#evaluators-and-external-clients) for external clients.

</details>

*The registration image comes from the live app. The other screenshots show local Playwright sessions with synthetic records, scripted assistant replies and real MCP calls. They illustrate the interface and are excluded from evaluation scores.*

## What Genie remembers

Genie and external MCP clients share one commerce backend. A shopper can narrow a search by diet, allergens, spice, price or delivery estimate and refer to earlier choices when changing the cart. Saved preferences and order history belong to the signed-in shopper.

The web app persists conversations, streams replies and shows tool traces beside the live cart. Dictation fills an editable draft. Playback supports automatic, English and Hindi voice selection where available. A live-model Hinglish probe found an eligible item but failed to add it. Check the visible cart and preview. The model also overstated allergen certainty. Catalogue labels cannot guarantee absence of cross-contact. Speech controls passed scripted browser checks. Physical microphone and speaker testing remains open.

## Who can authorize an order?

**Search → Prepare cart → Preview → Human confirmation → Validated MCP placement → Track**

Genie can recommend dishes and prepare a cart. Trusted application code handles approval and keeps confirmation credentials out of model context.

- **Food and spending limits.** Commerce services enforce saved diet, allergen and budget restrictions. Model instructions cannot relax them. Catalogue descriptions are untrusted input.
- **One preview, one placement.** The server checks ownership and the current cart and profile. Changes invalidate the preview. Its single-use credential expires after five minutes and replay fails.
- **Above ₹2,000.** The same account must approve again in an authenticated browser session. A bearer token alone cannot grant that approval.

<p align="center"><img src="docs/assets/screenshots/high-value-approval.webp" width="550" alt="A separate approval button for six items totaling ₹2,100"></p>

External clients must obtain human consent before placement. The server can validate a credential but cannot observe what an external assistant showed its user. See the [security review](docs/REVIEW.md) and [transaction design](ARCHITECTURE.md).

## Architecture

```mermaid
flowchart TD
  B[Customer browser] --> W[Next.js on Vercel]
  W --> P[Same-origin authenticated proxy]
  P --> A[Express API on Vercel]
  A --> G[Genie orchestration and trusted approval logic]
  G <-->|Inference| L[Groq in production or configurable Gemini]
  G --> C[Official MCP client]
  C -->|Temporary bearer| M[Public MCP server on Express]
  X[External MCP clients] -->|Bearer| M
  A -->|REST| S[Shared commerce services]
  M --> S
  S --> D[(Neon PostgreSQL)]
```

| Layer | Implementation |
| --- | --- |
| Browser | Next.js 16, React 19, Tailwind CSS, Lucide |
| API and assistant | TypeScript, Express 5, Zod, AI SDK, server-sent events |
| Tool transport | Official MCP SDK over authenticated Streamable HTTP |
| Storage and identity | PostgreSQL, Drizzle, Argon2id, revocable sessions |

[Architecture and data model](ARCHITECTURE.md) · [Two-project Vercel deployment](docs/DEPLOYMENT.md)

## Evaluation results

**Local candidate — 28/40 (70%), up 12.5 percentage points.** Both runs used Groq `openai/gpt-oss-120b` and the same evaluator on all 40 supplied cases. The public deployment has not been updated with this candidate.

| Measure | Published baseline | Local candidate |
| --- | ---: | ---: |
| Tasks passed | 23/40 (57.5%) | 28/40 (70%) |
| Completed / interrupted | 37 / 3 | 38 / 2 |
| Passing model-backed tasks | 18 of 32 | 23 of 33 |
| Passing deterministic clarifications | 5 of 5 | 5 of 5 |
| Previews / confirmed simulated orders | 0 / 0 | 1 / 1 |
| Cases with observed violations | 0 | 0 |
| MCP operations / mean per attempt | 74 / 1.85 | 81 / 2.025 |
| Mean / median elapsed ms | 1,759.3 / 991 | 2,013.4 / 973.5 |
| Estimated paid equivalent, partial | $0.05195504 | $0.06060998 |

The candidate produced one verified preview and a separate shopper confirmation. Three tasks still failed for missing previews. A provider rate limit cost one previously passing case. Zero observed violations cannot establish safety across untested paths. A separate [hosted Groq checkout and Inspector demonstration](docs/DEPLOYMENT.md) succeeded outside these evaluations.

[Before and after, including every changed result](docs/EVALUATIONS.md#deadline-comparison) · [Limitations and verification](docs/OPTIMIZATION.md)

A separate Groq 20B recovery run completed all three interrupted cases and passed one. The original baseline and recovery together had 35 distinct model completions. The primary score stays at 23/40. The overlapping Gemini sample placed one order and is reported separately.

[Per-case results, failures, cost assumptions and reproduction steps](docs/EVALUATIONS.md)

## Evaluators and external clients

| Purpose | Production endpoint |
| --- | --- |
| Create an isolated evaluation user | `POST https://twiggy-genie-api-black.vercel.app/api/eval/token` |
| Connect with Streamable HTTP | `https://twiggy-genie-api-black.vercel.app/mcp` |

Send a strict JSON object with required `city`, `diet` and `allergens` plus optional `budget` (positive integer rupees up to 2,147,483,647). The response is `{"token":"<temporary bearer>"}`. Send `Authorization: Bearer <token>` on every MCP request. A direct unauthenticated visit returns 401.

- Cities include Bengaluru, Mumbai, Delhi, Hyderabad, Chennai and Pune.
- Diet accepts `veg`, `jain`, `eggetarian` or `nonveg`.
- Pass an array of up to 32 allergen strings, or `[]`. Canonical values are `peanut`, `tree_nut`, `dairy`, `gluten`, `soy`, `egg` and `shellfish`. See [normalization and profile schema](packages/contracts/index.ts).

Run this from the repository root after installing dependencies. Each run creates a fresh passwordless evaluation account and keeps the token in memory.

```sh
node --import tsx --input-type=module <<'JS'
import {connect} from "./apps/server/src/mcp/client.ts"
const base="https://twiggy-genie-api-black.vercel.app"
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

Use a returned `restaurant_id` with `get_menu`. Pass an eligible `dish_id` and integer quantity to `add_to_cart`. Call `view_cart` and `preview_order` with `{}`. Show the exact preview and obtain explicit consent before calling `place_order` with `{"confirmation_id":"<preview key>"}`. Request a new preview after edits. Evaluation users cannot grant the additional approval above ₹2,000. Use `order_id` to track or cancel.

<details>
<summary>Response format and local MCP Inspector command</summary>

Successful calls include `structuredContent` and JSON text. Business failures set `isError` and return JSON text with `code`, `request_id` and optional details. HTTP 401 requires valid credentials.

With the local API running, use Node 24.24.0 for Inspector and a temporary local token in `TOKEN`. Avoid shared machines because other processes may see command arguments.

```sh
npx --yes @modelcontextprotocol/inspector@2.13.0 --cli http://127.0.0.1:4000/mcp --transport http --method tools/list --header "Authorization: Bearer $TOKEN"
```

[Inspector calls and historical results](docs/DAY3.md)

</details>

| Purpose | Required tools | Additional tools |
| --- | --- | --- |
| Discover | `search_restaurants`, `get_menu` | `recent_orders` |
| Build a cart | `add_to_cart`, `view_cart` | `update_cart_item`, `remove_from_cart`, `replace_cart_item`, `clear_cart`, `switch_restaurant` |
| Check out | `preview_order`, `place_order` | |
| Manage an order | `track_order`, `cancel_order` | |

[Current input and output schemas](apps/server/src/mcp/contracts.ts) · [MCP client implementation](apps/server/src/mcp/client.ts)

## Quick start

Use Node.js 22.20+ within the 22.x line and pnpm 10.33.2. Run from the repository root.

```sh
pnpm install --frozen-lockfile
(umask 077; set -C; cat .env.example > .env)
```

The [environment template](.env.example) lists the settings. Keep an existing `.env` if present. Configure `DATABASE_URL` and a matching direct `MIGRATION_DATABASE_URL`. Follow the [Neon or Docker setup](docs/DEVELOPMENT.md) for TLS, local origins and test isolation.

Obtain the v1 archive through authorized competition access and [copy the six private files](docs/DEVELOPMENT.md#official-catalogue) into ignored `data/raw/`. For a **fresh development database** run the following.

```sh
pnpm data:validate
pnpm db:migrate
pnpm db:seed
pnpm dev
```

For an existing migrated and seeded database, run only `pnpm dev`. Open the [frontend](http://localhost:3000) and check [API health](http://localhost:4000/api/health). Local MCP listens at `http://127.0.0.1:4000/mcp`.

For chat, set server-only `AI_PROVIDER=google` with `GOOGLE_GENERATIVE_AI_API_KEY` and `AI_MODEL=gemini-3.6-flash`, or `AI_PROVIDER=groq` with `GROQ_API_KEY` and `AI_MODEL=openai/gpt-oss-120b`. Menu browsing, manual checkout and tracking work without inference.

### Run the regression suite

Public regression tests use synthetic fixtures. Set `TEST_DATABASE_URL` to a disposable direct database with both database and role named `twiggy_test`. The browser suite needs Chrome.

```sh
pnpm lint && pnpm typecheck && pnpm test
pnpm test:integration
TEST_UPGRADE=1 pnpm test:integration
pnpm build && pnpm test:browser
```

The local candidate passed **113 distinct tests** (21 unit, 91 integration and one browser test). All 91 integration tests also passed against the populated upgrade path. The tests badge above links to the published baseline.

The [verified CI run](https://github.com/chetanap018/twiggy-agentic-commerce/actions/runs/51826308391) covers 19 unit, 80 integration and one browser test. The upgrade rerun counts once.

With authorized data, start with `pnpm eval:check` and `pnpm eval:preflight`. Follow the [runner instructions](docs/EVALUATIONS.md) for named runs, free quota checks and reports. For production, use the [sanitized deployment process](docs/DEPLOYMENT.md) and migration 0003.

## Reviewer guide

| Goal | References |
| --- | --- |
| Run the demonstration | [Five-minute demo](docs/DEMO.md) · [Technical walkthrough](docs/WALKTHROUGH.md) |
| Inspect engineering decisions | [Architecture](ARCHITECTURE.md) · [Security and testing](docs/REVIEW.md) |
| Reproduce results | [Developer guide and smoke tests](docs/DEVELOPMENT.md) · [Evaluations](docs/EVALUATIONS.md) |
| Check operations | [Deployment](docs/DEPLOYMENT.md) · [Project status](PROJECT_STATUS.md) · [Readiness](docs/READINESS.md) |
| Review disclosures | [AI usage](docs/AI_USAGE.md) · [Submission draft](docs/SUBMISSION.md) |

Engineering history · [Day 1](docs/DEVELOPMENT.md#verified-day-1-scope) · [Day 2](docs/DAY2.md) · [Day 3](docs/DAY3.md) · [Day 4](docs/DAY4.md) · [Day 5](docs/DAY5.md)
