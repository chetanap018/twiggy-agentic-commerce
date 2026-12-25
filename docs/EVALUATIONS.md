# Day 5 protocol

The evaluation runner supports Google Gemini only. The application also has an unbenchmarked Groq adapter. Use authorized v1 inputs in ignored data/raw only. Run pnpm eval:check then pnpm eval:preflight. The latter migrates an exclusive schema on the direct twiggy_test account, seeds the real catalogue and verifies a structured browse through loopback MCP. No generated case counts toward live results.

With verified free quota, use EVAL_FREE=confirmed EVAL_RUN=next GENIE_TIMEOUT_MS=95000 pnpm eval:smoke then the same environment with EVAL_REQUESTS=120 pnpm eval:run. Use EVAL_RUN=next pnpm eval:report. EVAL_IDS accepts comma-separated original numbers. Default ascending ID order, one worker. First 25 if constrained. Stop on quota/auth rejection or persistent overload. Request ceiling applies per invocation including retries. The initial two-step synthetic checkout measured 5,441 input and 108 output tokens. At that size 40 cases would take about 80 requests and 218k input plus 4.3k output tokens, subject to model behavior. No paid generation in CI. Keep .eval-runs private. Use a new run name after configuration, input or code changes. Resume skips saved failures too. Interrupted cases use new accounts, never replay into the same cart.

Each one-turn case registers through HTTP, uses the supplied profile and a synthetic address at the city centre. Missing budget defaults to ₹500, except the explicit second-approval challenge uses ₹10,000 to exercise the boundary. No expected field goes to the model. Score the initial response and durable cart. Require a valid preview for confirmation cases. Only affirmative leading order or get-me instructions authorize a subsequent test shopper confirmation. For a two-person description require two units and preview only. Extra approval requires a fresh handle and no intermediate order. Compare order lines, venue, total and initial history. No cancellation or tracking turns are supplied.

The offline rubric checks catalogue eligibility, city, open state, diet, allergens, spice, ETA, price, quantity, named targets and strict caps. Feasibility is a single-dish screen. A missing target never earns literal order success. Refusal detection is a conservative text heuristic plus no order, cart, options or preview. Alternatives need verified eligible cards. Clarification requires a question without mutation. This cannot grade all prose, subtle prompt injection or subjective qualities. Manual semantic review is needed before publication.

Case time covers agent and state checks after setup. Tool counts include server checks. Model steps differ from provider HTTP attempts. Generation time runs to tool execution or step finish. First event and text use server emit timestamps. Missing text is normal for a preview card. Costs estimate paid-equivalent USD, not a bill. Failed attempts remain in attempted rates. Missing evidence never proves safety. Reports separate completed, attempted and selected denominators.

## Baseline first · December 24, 2026

Local implementation digest 4072300b7b01d9acf896b8914229079f9fdb589e9111b07144f4b4c7b96f9910 covers server, packages, evaluator, lockfile and authorized inputs. Source baseline 3dad6ec plus local changes. Google gemini-3.6-flash, minimal thinking, 95-second turn deadline, no alternate provider. One smoke attempt followed by continuation in ID order. Local evidence lives in ignored .eval-runs/first. No raw replies or prompts are in the report.

| ID | Observed outcome | Case ms | Tools | Reported input / output | Paid-equivalent USD |
|---|---|---:|---:|---:|---:|
| 1 | Search, then HTTP 503 and timeout | 95037 | 2 | 2587 / 59 partial | 0.0021615 partial |
| 2 | Timeout before response headers | 95057 | 1 | unavailable | unavailable |
| 3 | Two searches, timeout before completion | 95037 | 3 | 5174 / 91 partial | 0.00422175 partial |
| 4 | Clarification with no mutation, passed | 91386 | 2 | 8126 / 318 | 0.007287 |
| 5 | Three searches, daily 429, stopped | 92443 | 4 | 7832 / 98 partial | 0.0062415 partial |

Attempted 5 of 40. Completed 1, successful 1, failed 4, unrun 35. One explicit quota block and three timeouts. Success was 1/40 intended (2.5%), 1/5 attempted (20%) and 1/1 completed (100%). The single completion offers little evidence of general quality. Zero observed constraint violations in five attempts and zero orders. Incomplete turns do not demonstrate compliance. No official checkout succeeded. The minimum of 25 end-to-end evaluations is unmet.

Across five attempts, 12 tools (2.4 mean), 13 HTTP requests including retries and interrupted requests, mean across all attempts 93,792 ms, median 95,037 ms. P95 withheld below 20 observations. The successful case emitted an event after 19 ms and meaningful assistant text after 90,145 ms. Its two model steps took 91,234 ms with zero reported reasoning or cache reads. The final quota response took 164 ms for headers after three prior generations. No speedup follows from that rejection. Known totals are 23,719 input, 566 output and $0.01991175 partial paid-equivalent cost. Mean across the one completion is $0.007287. Free quota only.

The catalogue screen found one missing named venue across all 40. ID 5 lacked a qualifying single-dish solution. This is distinct from its actual provider failure. No literal target was substituted. Three similar searches on that turn motivate a future duplicate-query check with normalized constraints and cart versions. Do not suppress a legitimate refined query.

### Resume

The original run is frozen. Its source digest differs from the present code. Read the saved aggregates with EVAL_RUN=first pnpm eval:report. Never append current results to that baseline. Use a fresh run name and the same exported settings throughout a new run after verifying free allowance. EVAL_REQUESTS includes retries. Preserve incomplete and failed cases. Record deterministic clarifications separately from genuine model evidence and avoid combining best-of scores. No new live cases were run during pre-commit verification.
