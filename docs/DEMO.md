# Five-minute product demonstration

Use the [live site](https://twiggy-genie-web-ten.vercel.app) in a fresh browser context. This is a presenter script. Keep the account screen, developer tools, tokens, real addresses, and raw dataset off the recording. Register a synthetic shopper in Bengaluru with a test delivery address, vegetarian diet and ₹900 budget before sharing. Verify provider capacity and the [API health response](https://twiggy-genie-api-black.vercel.app/api/health). Run Inspector separately and show the sanitized outcomes in [the deployment report](DEPLOYMENT.md).

| Clock | Show and say |
| --- | --- |
| 0:00–0:30 | “Twiggy Genie helps a shopper turn a request into a reviewable cart. These are simulated orders.” Show Profile, diet and budget. Explain that the profile belongs to the signed-in shopper. |
| 0:30–1:05 | Browse the available dishes. Pick one available item below ₹500. Point out restaurant, price, listed allergens and ETA. Missing allergen data is no guarantee of safety. |
| 1:05–1:55 | Type “Order one [displayed dish name] from the displayed menu. Add it to my cart and show the checkout preview.” Expand the tool traces. Explain how the model requests tools over authenticated MCP and the server rechecks current menu facts. If the model asks a question, answer it. If quota blocks generation, show the actual error and clearly label a switch to manual Browse. |
| 1:55–2:35 | Compare cart, line total and preview. Explain that the preview can expire and an edit invalidates approval. Show the empty order history before pressing Confirm. Only approve one simulated order for the test shopper. |
| 2:35–3:10 | Follow the order timeline from placement to acceptance. Explain that PostgreSQL stores state and the browser receives bounded event streams. If delayed, reopen Orders and distinguish a refresh from a live event. |
| 3:10–4:00 | Show the high-value branch on a second test profile with a ₹6,000 budget. Prepare a reviewable cart above ₹2,000 in advance. Press Confirm once. Show that there is still no order. Point out the second approval button. Only press it if you intend to place another simulated order. |
| 4:00–4:30 | Show the public MCP URL and the sanitized Inspector results. Explain why an invalid confirmation, replay and another user's tracking request failed. Never display live headers or a raw preview credential. |
| 4:30–5:00 | Show the current [evaluation report](EVALUATIONS.md) and [coverage matrix](READINESS.md). Give the attempted, genuine completion and success denominators. Discuss unnecessary clarification and free-tier limits. Conclude with what you would improve. |

## Technical walkthrough rehearsal

Start with the [58-question guide](WALKTHROUGH.md). Trace an order from the Next.js proxy through the Express session, conversation lease, temporary MCP token, cart transaction, expiring preview and conditional confirmation consumption. Explain why an inference retry is limited to rejected generation requests. A lost write response requires reading durable state before any further edit. Identify which checks still work when a hidden evaluator calls MCP directly. Distinguish the published Day 5 commit from subsequent local source used to deploy. Rehearse the official evaluation counts separately from the browser and Inspector orders.
