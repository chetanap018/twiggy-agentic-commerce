# Deadline validation · December 27, 2026

The [full comparison](EVALUATIONS.md#deadline-comparison) improved from 23/40 to 28/40 on Groq 120B. One simulated order reached placement after a separate approval. Three requests still missed a preview. Keep production unchanged pending review. The comparison uses the Git baseline `56f3eac` and preserves the original run and scorer. All evaluation writes used isolated PostgreSQL schemas.

## Diagnosis before changes

The saved rows record tool names, outcomes and counts. They omit search arguments and replies. A successful search RPC does not imply a matching dish.

| Priority | Primary case IDs | Evidence and response |
| --- | --- | --- |
| 1 | 1, 22, 36 and 8 | Each stopped after a cart read and search. Three missed previews and one ended in a question. No add was attempted. Progress clear delegated orders, but never infer permission from a headcount alone. |
| 2 | 7, 13 and 4 | Two extra questions, one missing question. Use known profile facts and ask for only the unresolved choice. |
| 3 | 9, 27 | No verified recommendation passed the rubric. Empty results and mismatched options cannot be distinguished from traces. Prefer structured matches. |
| 4 | 5, 15, 20, 29, 34 | The offline single-dish feasibility screen found no match. For 15 and 29 some candidates failed only the dish check, for 20 only the cuisine check. Case 34 recorded a safe refusal. These may be impossible or reflect limitations of string matching or the scorer. Keep the failures. |
| 5 | 2, 6, 35 | Two stream/service interruptions and one rate limit. Case 6 also lacked the named venue. Neither timeout nor incorrect tool selection can be established for the stream errors. |

No confirmed reference, quantity or harness failures in these 17. The one-turn suite does not test follow-ups. Cases 4, 7, 15 and 34 made multiple searches. Identical arguments cannot be assumed. No successful primary cart writes, hence no evidence of redundant menu reads after additions.

## Preselected comparison

Attempt all 40 in ascending order on openai/gpt-oss-120b, 95 s, seven steps, 16 tools. Use a separate immutable run with an 80-request ceiling to reserve free capacity. If interrupted, compare every attempted ID to the same baseline IDs. The first ten in file order are the minimum diagnostic panel covering ordering, discovery, ambiguity, safety and infeasible requests. Never substitute a recovered result. Separately check original multi-turn variants with synthetic shoppers and no inferred approval. No bonus probe or scripted turn counts toward the score.

## What changes in the candidate

For a first-turn request with an empty cart, Genie recognizes a narrow set of explicit single-serving delegations. The model still needs to call search. The server intersects request and profile filters, then sorts the returned MCP shortlist by descending dish rating, shorter ETA, lower price and stable ID. This is a ranking of returned candidates only. It does not optimize across the whole city. Named targets, multiple servings, cuisines, conditions and unsupported modifiers stay outside automatic selection.

Genie tries at most one automatic selection. A current menu check precedes the MCP add. A new cart read, another menu check and a server preview precede the confirmation button. The model never gets the confirmation ID. An uncertain write is reconciled without replay. If the cart was changed but preview failed, inspect the actual cart before continuing.

Repeated identical discovery calls reuse the last shortlist until an edit, within that turn only. A model cart read can reuse the current turn's cart. Preview always reads again. Relative price and spice bounds for a single-line swap use the current price and the menu's spice value. A relative preference alone does not authorize a swap. Bare incremental edits require a single cart line. Written quantities such as “set the quantity to two” still rely on a correct model update call. An increment cannot stand in for that update.

## Verification

- Local tests cover delegated preview without an order, repeated reads, read-only requests, ambiguous or conditional targets, failed constraints, stale handles, relative swaps, ranking, and previously eligible meals after a profile change.
- Streamable HTTP tests combine price, spice, quantity, dietary and allergen constraints. They also change venue availability after discovery and catalogue facts after preview. SQL checks confirm unchanged quantity after a rejected edit, zero orders and an unused confirmation after a failed placement.
- Existing tests cover malformed arguments, payload price or identity spoofing, bogus and expired credentials, concurrent placement, profile changes, owner isolation, restaurant conflicts, unsafe descriptions and independent approval above ₹2,000. The synthetic clients share a loopback IP. The larger integration suite sets a test-only MCP request limit of 1,000. Production limits and schemas are unchanged.
- Chrome observed a submitted simulated order reach ACCEPTED, reloaded the page, opened a new SSE stream, reached DELIVERED and checked the persisted five-stage history. This exercises reconnection by reload. It does not simulate every network failure.
- Scripted memory verification recalled an earlier purchase through MCP, found it on the current menu, then excluded it after the profile added a conflicting allergen. This checks grounding and policy, not how often the live model chooses a useful usual meal.

### Separate holdout probes

These requests were authored after implementation and sent to the real Groq 120B model against synthetic menus. Model text alone earns no credit for a cart edit. These probes never submitted confirmation and do not contribute to the official 40-case comparison.

- A new English delegation below ₹205 returned one eligible ₹128 dish and a verified ₹128 preview in one model generation. The order count stayed zero.
- A Hinglish request identified the eligible ₹169 item, retained a ₹360 cap, vegetarian diet and peanut exclusion, but the reply announced an addition that never occurred. The two-serving follow-up understood the reference in prose and asked a further question. No add, preview or order occurred across the two turns. This is a failed cart workflow. The reply also overstated the catalogue evidence by describing an item as peanut-free. Missing allergen labels cannot establish absence of cross-contact. Do not treat prose as a safety guarantee.
- Time-of-day recommendations had mixed results. With no prior search, the noon and controlled 20:00 turns both ended in stream/service failures. In a separate pair with the same menu preloaded through Browse, identical wording led to a ₹189 lunch thali at noon IST and a ₹198 dinner platter at a simulated 20:00 IST. Both came from the open venue, matched the vegetarian profile and ₹380 budget, and listed no excluded peanuts. Both carts stayed empty. The local probe changed only the hour formatter for the evening turn. This small pair establishes neither broad reliability nor a live evening test.

### Manual audio check

Use Chrome on HTTPS with a test account and a working microphone. Select Dictate, grant microphone permission and say a short search request. Check the editable draft and verify no tool runs until Send. Correct one word, send once, then use Listen, Stop, Hindi or English playback, Mute and Unmute on the response. Confirm the sound and language on your device. Speech cannot approve an order. Browser automation supplied a transcript event and intercepted speech synthesis. It did not exercise physical hardware.

## Technical walkthrough

In the baseline, a clear delegated request stopped after cart inspection and search. No cart addition or preview appeared in the trace. The candidate takes a ranked eligible result through a fresh menu check, add, cart verification and preview. In the rerun that case reached preview in one generation. The evaluator sent a separate shopper confirmation before placement. That distinction matters because “choose for me” grants selection authority only. A generated reply cannot spend the shopper's money.

## Reproduction and rollback

Use the [existing isolated runner](EVALUATIONS.md#reproduction) with a fresh run name, the 120B model, 38 seconds between cases and a request ceiling of 80. Confirm free capacity first. Run `node --import tsx ops/evidence.ts RUN_NAME` on each local evidence directory to inspect totals. Keep case files private. The scorer, expected outcomes, catalogue, public tools and database schema are unchanged. Production stays at the prior deployment until a separate release decision. The application changes are confined to the Genie agent, shop and selection module.

### Release recommendation

Hold the application patch for review. The aggregate gain is real for this sample, but the mean latency, tool count and estimated cost rose. The mixed-language discrepancy and allergen wording need attention before relying on chat for checkout. Keep the known working deployment available. Before any approved release, verify free model allowance, hosted CI and a fresh end-to-end smoke check on that revision.
