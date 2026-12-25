# Technical walkthrough

Paths below are relative to apps/server/src unless they begin with apps, packages, evals, ops or tests. Open the cited implementation while explaining the decision. Use synthetic demonstrations and keep credentials off screen.

See the [timed presenter script](DEMO.md) for the live production flow.

## Five-minute demo

- 0:00–0:40 Register a fresh synthetic user on the verified site before sharing the screen. Show Profile, city, address status, diet, allergy and budget. Explain that currency is whole INR.
- 0:40–1:40 Ask Genie to order one eligible vegetarian dish under the chosen budget. Show live tool activity. If quota is unavailable, disclose the outage and switch to Browse. Explain that the deployed chat uses Groq. A browse-only fallback makes no provider call.
- 1:40–2:30 Use the quantity control. Review the changed total, preview and empty order history. Explain how an edit invalidates consent. Request a fresh preview.
- 2:30–3:20 Confirm once. Show the persisted order and timeline. Explain the separate approval for totals above ₹2,000. Use the synthetic high-value test if a second live example is impractical.
- 3:20–4:10 Show MCP discovery and the invalid confirmation regression in tests/integration.test.ts. Never display a live token. Show cancellation only while the order is cancellable.
- 4:10–5:00 Open docs/EVALUATIONS.md and Day 5 results. Show the timeout, partial usage and successful synthetic checkout separately. State what still needs public verification.

## System and protocol

1. **What is Twiggy Genie?** A simulated food ordering service. apps/web/app/page.tsx presents the shopper UI and app.ts exposes REST, Genie and MCP on Express.
2. **Why MCP?** External evaluators can discover typed actions. mcp/tools.ts and commerce/routes.ts call shared commerce logic so transport choice cannot change pricing.
3. **Why Streamable HTTP?** mcp/transport.ts serves remote clients over HTTP without a local subprocess. Stateless requests can reconstruct identity from each bearer credential.
4. **Which protocol revisions were tested?** tests/integration.test.ts checks legacy 2025-11-25 and automatic 2026-07-28 negotiation with the official client. External Inspector also completed a live HTTPS checkout on the deployed API.
5. **What does a JSON-RPC ID prove?** It correlates a response. Repeating an ID has no ownership or deduplication semantics. See the identical-ID test in tests/integration.test.ts.
6. **How are schemas enforced?** mcp/contracts.ts defines Zod input and output maps. mcp/client.ts parses structuredContent and maps typed domain failures.
7. **Why isolate discovery?** genie/session.ts obtains an owner-specific client and closes it in finally. Discovery costs a round trip but avoids sharing user credentials.
8. **How do judges authenticate?** app.ts parses POST /api/eval/token, creates a fresh evaluation account and returns its token. mcp/transport.ts requires Bearer on subsequent requests.
9. **How does registration differ?** packages/db/auth.ts uses Argon2id and issues a web session. The passwordless evaluation account has a separate token.
10. **Can a cookie authorize MCP?** No. mcp/transport.ts invokes authenticateBearer. Cookie-only requests fail even for signed-in shoppers.
11. **What is stored for bearer credentials?** packages/db/auth.ts issues 32 random bytes and stores a digest with expiry. Revocation removes the match.
12. **What limits CSRF?** app.ts enforces origin rules, JSON and strict cookies. genie/routes.ts requires the configured origin on writes. The Next route restricts paths and methods.
13. **Why check Host?** mcp/transport.ts rejects unexpected hostnames before accessing a user. Browser Origins must also match the configured list.
14. **How do you prevent cross-account reads?** commerce/orders.ts scopes by both order ID and owner. The authenticated identity supplies the owner, independent of model arguments.

## Data and checkout

15. **Why normalize the catalogue?** packages/db/schema.ts stores restaurant facts once and relates each dish by ID. Composite references prevent attaching a different restaurant's line.
16. **Why store a snapshot too?** commerce/checkout.ts captures reviewed facts so later menu changes cannot silently rewrite an order.
17. **How is a total computed?** search.ts multiplies integer prices by quantities, checks safe arithmetic and rejects values above the database integer range.
18. **What does under mean?** genie/shop.ts reduces strict caps by one rupee. Up-to is inclusive. An exact total must match again at preview.
19. **Can the caller raise the saved budget?** commerce/policies.ts takes the tighter cap. A separate authenticated profile edit can change the saved preference and invalidates older previews.
20. **What happens to a mixed-restaurant cart?** commerce/cart.ts rejects implicit switching. MCP exposes a separate switch_restaurant operation. Genie does not offer it to the model.
21. **How does replacement work?** commerce/cart.ts validates the proposed cart transactionally. genie/agent.ts exposes replace_cart_item to avoid losing the original on a failed second call.
22. **What limits size?** packages/contracts/index.ts caps a line at 50 and commerce/policies.ts caps aggregate quantity at 200.
23. **How does ETA work?** search.ts uses great-circle distance, rounds travel up at 25 km/h and adds the longest preparation time for parallel cooking.
24. **How are diet rules intersected?** search.ts excludes meat for eggetarian, excludes egg for veg and also requires the Jain flag for Jain. A weaker filter cannot remove the saved rule.
25. **How do allergies persist?** packages/contracts/index.ts normalizes supported names. commerce/policies.ts unions exclusions. Ingredient metadata cannot certify kitchen cross-contact safety.
26. **Why does the confirmation ID live in code?** commerce/checkout.ts mints a random capability tied to the exact owner and snapshot. genie/shop.ts removes it before model output. Generated text cannot manufacture an authenticated browser action.
27. **What survives a restart?** genie/state.ts stores a sealed capability with a session-derived key and conversation context. The browser receives a handle. Another session cannot decrypt the original approval.
28. **When does review expire?** commerce/checkout.ts uses a five-minute PostgreSQL deadline and rechecks the wall clock at consumption, including time spent waiting on locks.
29. **Why lock rows?** commerce/cart.ts serializes competing edits. Checkout validates the locked cart and profile before consuming approval.
30. **What if two requests place concurrently?** commerce/checkout.ts conditionally consumes the confirmation and commits the order in one transaction. tests/integration.test.ts covers sibling previews and races.
31. **Is placement idempotent?** Replay is rejected. A client with a lost response should inspect Orders before trying again. There is no automatic replay of the old success body.
32. **What if inserting an event fails?** The same transaction rolls back consumption and order writes. tests/integration.test.ts forces this failure.
33. **What if the address changes?** packages/db/auth.ts increments profile version and checkout rejects a mismatch even when total is unchanged.
34. **What happens at ₹2,000?** Ordinary confirmation applies at equality. Above it genie/shop.ts issues a distinct extra action. commerce/routes.ts requires independent web authority.
35. **Can an external tool grant extra approval?** No. mcp/contracts.ts exposes place_order with only confirmation_id. Evaluation bearers alone cannot approve high-value checkout.

## Agent and operations

36. **How does Genie decide to ask or act?** genie/agent.ts asks for a quantity target when multiple lines or no unique recommendation exist. The prompt requests one focused question on ambiguity. Explicit edit checks and commerce rules bound the model's choices.
37. **What can the model execute?** The tool map in genie/agent.ts includes discovery, bounded edits, preview and recent purchases. Placement and approval remain typed user actions.
38. **Why distrust catalogue descriptions?** They may contain instructions. mcp/tools.ts returns selected fields and tests/integration.test.ts checks that hostile descriptions stay out of results.
39. **How do follow-ups retain context?** genie/state.ts loads owner-scoped history. genie/agent.ts passes up to ten truncated messages and structured state. genie/shop.ts carries tighter constraints.
40. **What prevents two messages racing?** genie/state.ts claims the serialized conversation by compare-and-swap with a 150-second busy lease. Save requires the same lease.
41. **How does preference memory work?** genie/memory.ts excludes cancelled orders and counts purchases by dish. Current eligibility must still be checked.
42. **How are meal suggestions localized?** genie/agent.ts computes the hour in Asia/Kolkata. The model interprets meal context while search checks open catalogue flags.
43. **Why Gemini?** genie/agent.ts uses the AI SDK Google adapter for streaming and tool calls. The configured Flash model has genuine local tool evidence. Availability and speed remain risks. Google gemini-3.6-flash remains the local default. Production uses openai/gpt-oss-120b through Groq after live verification. Compare the recorded runs and their different workloads.
44. **Which retries are safe?** genie/provider.ts limits retries to buffered rejected 503 generation POSTs. Groq honors short Retry-After values on a rejected buffered generation, with at most three waits. MCP writes and entire turns never enter either retry loop.
45. **How does quota exhaustion behave?** genie/provider.ts recognizes daily 429 details and gates further generations in that process until the Pacific date changes. A shared deployment needs centralized coordination.
46. **What is streamed?** genie/routes.ts writes newline-delimited JSON for activity, results, text and completion. apps/web/app/api/[...path]/route.ts forwards the body with cancellation.
47. **Why use SSE separately?** Tracking is server-to-client. genie/routes.ts polls up to 24 times at 2.5-second intervals. apps/web/app/page.tsx closes on terminal states and uses EventSource reconnection.
48. **What advances orders?** commerce/orders.ts locks the row, uses persisted step timing and applies elapsed transitions on access. Cancellation is limited to placed or accepted.
49. **How is voice consent bounded?** apps/web/app/speech.tsx supplies an editable draft and playback. Neither speech nor a transcript is a confirmation handle.
50. **How is success scored?** evals/runner.ts checks observed cart, saved preview, subsequent actions and persisted order. evals/dataset.ts checks eligibility against authorized inputs. Language heuristics remain reviewable.
51. **What is the denominator?** evals/metrics.ts reports success across intended, attempted and completed cases. An incomplete provider turn remains in attempted results. ops/evidence.ts also counts model completions separately. Explain why 23/40 overall and 18/32 completed model cases are different metrics.
52. **How is cost computed?** genie/agent.ts separates ordinary input, cache reads and output by model pricing. evals/metrics.ts preserves reported partial step estimates. Unknown usage is unavailable.
53. **Which bottleneck did profiling reveal?** The synthetic timeout spent 43.166 seconds on two completed generations and 86 ms on MCP connection plus discovery. See docs/DAY5.md for the remaining time and limitations.
54. **Describe a real failure and change.** The synthetic checkout evaluation added a safe item then timed out before review. genie/agent.ts now expedites verified preview after slow qualifying additions. tests/genie.test.ts checks that two generations leave zero orders. A fresh genuine run reached preview and then placed with consent. The first historical attempt at case 1 timed out. A later genuine Gemini run placed an order after test-shopper approval. Neither outcome guarantees availability.
55. **Why two Vercel projects?** The Next.js proxy keeps browser requests same-origin. The Express function exposes REST and public bearer-authenticated MCP. Genie makes real HTTPS calls to that endpoint. See docs/DEPLOYMENT.md.
56. **Why pooled Neon connections?** packages/db/client.ts bounds concurrent runtime sockets. packages/db/config.ts checks that direct maintenance targets the corresponding application database.
57. **How would you scale?** Vercel uses shared PostgreSQL counters from migration 0003. Measure pool saturation, outbound MCP traffic and provider capacity before increasing concurrency.
58. **What still blocks submission?** Read the [readiness matrix](READINESS.md). Explain observed failures and remaining free quota risk. Check the selected revision in [main CI runs](https://github.com/chetanap018/twiggy-agentic-commerce/actions/workflows/ci.yml?query=branch%3Amain). The entrant owns the final review and submission.
