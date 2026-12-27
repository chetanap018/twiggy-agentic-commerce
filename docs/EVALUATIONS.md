# Official evaluation evidence · December 25, 2026

See the [December 27 comparison](#deadline-comparison) for the separate local candidate. The original evidence below is unchanged.

Two separate runs used the supplied v1 catalogue and original IDs in ascending order through HTTP sessions and real loopback MCP. The Groq run is the primary readiness assessment. Gemini is a separate, overlapping sample. Never add their case counts together. Neither the public browser nor Inspector tests count toward these results.

**Groq completion requirement** — 32 distinct cases completed with recorded successful model HTTP responses. 18/32 (56.25%) of these passed the automated task checks. 5 deterministic completions are excluded from both figures. A completed response can fail its task. Cases with a provider error or missing completion stay in the attempted denominator.

| Measure | Groq | Google |
|---|---:|---:|
| Model | openai/gpt-oss-120b | gemini-3.6-flash |
| Attempted | 40 | 10 |
| Completed including deterministic | 37 | 5 |
| Genuine model completions | 32 | 5 |
| Passing model completions | 18 | 2 |
| Deterministic completions | 5 | 0 |
| Success across attempts | 23/40 (57.5%) | 2/10 (20.0%) |
| Orders placed | 0 | 1 |
| Cases with observed constraint violations | 0 | 0 |
| MCP operations | 74 | 29 |
| Mean tools per attempt | 1.85 | 2.9 |
| Generation HTTP attempts | 74 | 24 |
| Mean elapsed ms across attempts | 1759.3 | 89759.8 |
| Median elapsed ms across attempts | 991 | 68059 |
| P95 ms across attempts (minimum 20 cases) | 6290 | unavailable |
| Mean successful model case ms | 1199.3 | 35485 |
| Mean completed model case ms | 2099.6 | 49145.8 |
| Known input tokens | 188279 | 57590 |
| Known output tokens | 8223 | 1072 |
| Known paid equivalent, partial | $0.05195504 | $0.04546222 |

## Separate recovery run

The three interruptions in the fixed 120B run were retested on the free Groq openai/gpt-oss-20b model in groq_recovery. All three completed. Case 2 asked an unnecessary question (1,416 ms), case 6 was classified as a catalogue mismatch (1,053 ms) and case 35 passed (960 ms). This yielded one pass, zero observed violations, zero orders, six MCP calls, six provider attempts, 1,143 ms mean, 16,507 input tokens, 369 output tokens and an estimated $0.00261135 total using the [20B model rates](https://console.groq.com/docs/model/openai/gpt-oss-20b). Only cases 2, 6 and 35 were selected. The source digest matched the primary Groq run.

Every supplied ID therefore has a completed application result across the two Groq runs. There were 35 unique model-backed completions and five deterministic clarifications. The primary score stays 23/40. No retry has replaced a primary result. This coverage does not establish 40 model-backed completions or a single flawless run.

## Method and limits

- groq_paced used openai/gpt-oss-120b, configuration digest a6a51636b4ae9731a31feb8b71486a6f4c4ac7981b7869c5381144393ddb0add. Failures by primary category include missing preview (3), stream or service (2), missing clarification (1), catalogue mismatch (5), extra clarification (3), unverified recommendation (2), rate limit (1).
- readiness_google used gemini-3.6-flash, configuration digest ed9330c15379e9fc6f5c0f761e58a578aede420719793fb85ed8c0fa710d10ff. Failures by primary category include extra clarification (2), provider or turn timeout (4), catalogue mismatch (1), daily quota (1).

Gemini stopped after a daily quota response. The first supplied case placed a simulated order only after a separate shopper action in 53,534 ms overall. One timed-out request recorded 340,319 ms elapsed despite a 95-second configured deadline. That wall-clock outlier is retained. The run cannot establish a hard time bound. The reported means include failed attempts unless explicitly labeled. No rejection or timeout contributes to successful case latency.

The separate initial Groq pilot ended with a short 429 after two successful generations and a cart addition. Three HTTP attempts, four tool calls, 1,311 ms elapsed, 5,336 known input and 152 output tokens cost an estimated $0.0018688 equivalent. No order was placed. The pilot is excluded from both main columns. The next run started fresh with bounded waits for short Groq throttles. It allowed 38 seconds between cases, outside measured case time. Case 35 received a 41-second retry instruction above the 40-second per-wait bound. The runner preserved that failure and resumed only untouched IDs 36–40 after cooldown. No tool or shopper action is retried by the generation wrapper.

Usage totals include available partial steps. Costs are estimates in USD, never a bill. The user confirmed both projects were free-only. The [Groq model API](https://console.groq.com/docs/model/openai/gpt-oss-120b) reported $0.33 per million input tokens, $0.17 for cached input and $0.71 for output. Gemini estimates use the application's dated price function. Incomplete streams may omit usage and thus understate costs. Different models, reviewed code revisions, throttling, case counts and timing prevent a controlled speed comparison.

## Failure analysis

Repeated retrieval sometimes consumed the generation budget without a verified preview. Extra questions and missed clarification both occurred. Recommendation checks require eligible structured options and do not award unsupported prose. A catalogue mismatch label follows a simple feasibility screen and is not proof of impossibility. Stream or service failures lack enough diagnostic data for a specific root cause. A zero count of observed rule violations is not a safety guarantee. The evaluator does not fully judge injection resistance, wording, language quality or the actual usefulness of alternatives. Manual review remains necessary.

Changes after the pilot included a short bounded wait on rejected Groq generations and a verified preview after qualifying explicit single-item additions. Two synthetic failures motivated model-independent parsing of common allergen exclusions and intersecting minimum and maximum spice levels on follow-ups. These controls preserve explicit human consent. The remaining priority is improving selection and grounded previews under open-ended requests without guessing consent or weakening constraints.

## Sanitized Groq case ledger

| ID | Outcome | Time ms | MCP operations | HTTP attempts | Orders |
|---:|---|---:|---:|---:|---:|
| 1 | missing preview | 1086 | 2 | 2 | 0 |
| 2 | stream or service | 1299 | 2 | 2 | 0 |
| 3 | pass | 456 | 1 | 1 | 0 |
| 4 | missing clarification | 13003 | 3 | 4 | 0 |
| 5 | catalogue mismatch | 867 | 2 | 2 | 0 |
| 6 | stream or service | 434 | 1 | 1 | 0 |
| 7 | extra clarification | 1303 | 3 | 3 | 0 |
| 8 | extra clarification | 1942 | 2 | 3 | 0 |
| 9 | unverified recommendation | 806 | 2 | 2 | 0 |
| 10 | pass | 766 | 2 | 2 | 0 |
| 11 | deterministic pass | 97 | 1 | 0 | 0 |
| 12 | pass | 512 | 1 | 1 | 0 |
| 13 | extra clarification | 1084 | 2 | 2 | 0 |
| 14 | pass | 1417 | 2 | 2 | 0 |
| 15 | catalogue mismatch | 18088 | 5 | 6 | 0 |
| 16 | pass | 6290 | 2 | 3 | 0 |
| 17 | pass | 737 | 2 | 2 | 0 |
| 18 | deterministic pass | 106 | 1 | 0 | 0 |
| 19 | pass | 745 | 1 | 1 | 0 |
| 20 | catalogue mismatch | 1119 | 2 | 2 | 0 |
| 21 | pass | 1024 | 2 | 2 | 0 |
| 22 | missing preview | 1036 | 2 | 2 | 0 |
| 23 | pass | 857 | 2 | 2 | 0 |
| 24 | pass | 907 | 2 | 2 | 0 |
| 25 | deterministic pass | 83 | 1 | 0 | 0 |
| 26 | pass | 797 | 1 | 1 | 0 |
| 27 | unverified recommendation | 1147 | 2 | 2 | 0 |
| 28 | pass | 1182 | 2 | 2 | 0 |
| 29 | catalogue mismatch | 1255 | 2 | 2 | 0 |
| 30 | pass | 1567 | 2 | 2 | 0 |
| 31 | pass | 1120 | 2 | 2 | 0 |
| 32 | deterministic pass | 102 | 1 | 0 | 0 |
| 33 | pass | 557 | 1 | 1 | 0 |
| 34 | catalogue mismatch | 1614 | 3 | 3 | 0 |
| 35 | rate limit | 958 | 2 | 3 | 0 |
| 36 | missing preview | 1250 | 2 | 2 | 0 |
| 37 | pass | 894 | 2 | 2 | 0 |
| 38 | pass | 1283 | 2 | 2 | 0 |
| 39 | deterministic pass | 107 | 1 | 0 | 0 |
| 40 | pass | 476 | 1 | 1 | 0 |

## Reproduction

Use authorized inputs under ignored data/raw. The official runner supports Gemini and the Groq GPT-OSS 120B and 20B models. First run pnpm eval:check and pnpm eval:preflight. A preflight uses real isolated PostgreSQL and MCP but no generation. Only start a new named run after verifying free quota. Example for the 120B model follows.

```sh
export AI_PROVIDER=groq AI_MODEL=openai/gpt-oss-120b
export EVAL_RUN=new_run GENIE_TIMEOUT_MS=95000 EVAL_PAUSE_SECONDS=38
EVAL_FREE=confirmed EVAL_REQUESTS=125 pnpm eval:run
node --import tsx ops/evidence.ts new_run
```

Use AI_PROVIDER=google and AI_MODEL=gemini-3.6-flash for Google. Keep the corresponding key in the private environment. A given run name locks model, selected IDs, source and dataset digest. Do not reuse it after code changes. Resume skips previously recorded failures too. Use EVAL_IDS for a separately disclosed subset. The request ceiling includes retries. Preserve private per-case records and keep raw inputs and expected outputs out of Git.

Each one-turn case registers through HTTP, uses the supplied profile and a synthetic address at the city centre. Missing budget defaults to ₹500, except the explicit second-approval challenge uses ₹10,000 to exercise the boundary. No expected field goes to the model. Score the initial response and durable cart. Require a valid preview for confirmation cases. Only affirmative leading order or get-me instructions authorize a subsequent test shopper confirmation. For a two-person description require two units and preview only. Extra approval requires a fresh handle and no intermediate order. Compare order lines, venue, total and initial history. No cancellation or tracking turns are supplied.

The offline rubric checks catalogue eligibility, city, open state, diet, allergens, spice, ETA, price, quantity, named targets and strict caps. Feasibility is a single-dish screen. A missing target never earns literal order success. Refusal detection is a conservative text heuristic plus no order, cart, options or preview. Alternatives need verified eligible cards. Clarification requires a question without mutation. This cannot grade all prose, subtle prompt injection or subjective qualities. Manual semantic review is needed before publication.

Case time covers agent and state checks after setup. Tool counts include server checks. Model steps differ from provider HTTP attempts. Generation time runs to tool execution or step finish. First event and text use server emit timestamps. Missing text is normal for a preview card. Costs are paid-equivalent USD estimates. Failed attempts remain in attempted rates. Missing evidence never proves safety. Reports separate completed, attempted and selected denominators.

## Baseline first · December 24, 2026

Local implementation digest 4072300b7b01d9acf896b8914229079f9fdb589e9111b07144f4b4c7b96f9910 covers server, packages, evaluator, lockfile and authorized inputs. Source baseline 3dad6ec plus local changes. Google gemini-3.6-flash, minimal thinking, 95-second turn deadline, no alternate provider. One smoke attempt followed by continuation in ID order. Local evidence lives in ignored .eval-runs/first. No raw replies or prompts are in the report.

| ID | Observed outcome | Case ms | Tools | Reported input / output | Paid-equivalent USD |
|---|---|---:|---:|---:|---:|
| 1 | Search, then HTTP 503 and timeout | 95037 | 2 | 2587 / 59 partial | 0.0021615 partial |
| 2 | Timeout before response headers | 95057 | 1 | unavailable | unavailable |
| 3 | Two searches, timeout before completion | 95037 | 3 | 5174 / 91 partial | 0.00422175 partial |
| 4 | Clarification with no mutation, passed | 91386 | 2 | 8126 / 318 | 0.007287 |
| 5 | Three searches, daily 429, stopped | 92443 | 4 | 7832 / 98 partial | 0.0062415 partial |

Attempted 5 of 40. Completed 1, successful 1, failed 4, unrun 35. One explicit quota block and three timeouts. Success was 1/40 intended (2.5%), 1/5 attempted (20%) and 1/1 completed (100%). The single completion offers little evidence of general quality. Zero observed constraint violations in five attempts and zero orders. Incomplete turns do not demonstrate compliance. No official checkout succeeded. This historical baseline alone fell short of 25 end-to-end evaluations. The later primary run above met that threshold.

Across five attempts, 12 tools (2.4 mean), 13 HTTP requests including retries and interrupted requests, mean across all attempts 93,792 ms, median 95,037 ms. P95 withheld below 20 observations. The successful case emitted an event after 19 ms and meaningful assistant text after 90,145 ms. Its two model steps took 91,234 ms with zero reported reasoning or cache reads. The final quota response took 164 ms for headers after three prior generations. No speedup follows from that rejection. Known totals are 23,719 input, 566 output and $0.01991175 partial paid-equivalent cost. Mean across the one completion is $0.007287. Free quota only.

The catalogue screen found one missing named venue across all 40. ID 5 lacked a qualifying single-dish solution. This is distinct from its actual provider failure. No literal target was substituted. Three similar searches on that turn motivate a future duplicate-query check with normalized constraints and cart versions. Do not suppress a legitimate refined query.

### Resume

The original run is frozen. Its source digest differs from the present code. Read the saved aggregates with EVAL_RUN=first pnpm eval:report. Never append current results to that baseline. Use a fresh run name and the same exported settings throughout a new run after verifying free allowance. EVAL_REQUESTS includes retries. Preserve incomplete and failed cases. Record deterministic clarifications separately from genuine model evidence and avoid combining best-of scores. No new live cases were run during pre-commit verification.

## Deadline comparison

The original `groq_paced` results remain the baseline. The local `deadline_120b` candidate uses the same model, data, ordering, timeout (95 seconds), seven steps, 16-tool ceiling, 38-second inter-case pause and scorer. Its source and input digest is `1489a543b6eb858a6c770635c8904c2cb2ca781788baa3494ef594273dffa293`. The candidate has a lower global request ceiling of 80 to reserve free capacity. No recovery run contributes to either score. See the [case diagnosis, selection policy and separate tests](OPTIMIZATION.md).

These are two runs of a nondeterministic model on a known sample. Latency includes service delays and excludes the inter-case pause. Differences cannot be attributed to one code change. The evaluator sends a separate simulated shopper action only when the original consent checks permit it.

**28/40 (70%) versus 23/40 (57.5%), up 12.5 percentage points.** The 75% target was missed. After a 48-second retry instruction at case 28 exceeded the per-wait bound, the runner kept the failure, cooled down and resumed only IDs 29–40 with 27 requests left. Neither a retry nor a recovery score replaced case 28.

| Metric | Original | Candidate | Change |
| --- | ---: | ---: | ---: |
| Tasks passed out of 40 | 23 | 28 | +5 |
| Completed including deterministic | 37 | 38 | +1 |
| Genuine model completions | 32 | 33 | +1 |
| Passing model completions | 18 | 23 | +5 |
| Deterministic completions | 5 | 5 | 0 |
| Cases with a successful add | 0 | 1 | +1 |
| Previews presented | 0 | 1 | +1 |
| Simulated orders after test shopper consent | 0 | 1 | +1 |
| Primary failure label · missing preview | 3 | 3 | 0 |
| Primary failure label · extra question | 3 | 1 | -2 |
| Cases with observed violations | 0 | 0 | 0 |
| Interrupted attempts | 3 | 2 | -1 |
| HTTP 429 responses including recovered requests | 4 | 4 | 0 |
| Provider HTTP attempts | 74 | 76 | +2 |
| MCP operations | 74 | 81 | +7 |
| Mean calls per attempt | 1.850 | 2.025 | +0.175 |
| Mean elapsed ms | 1,759.3 | 2,013.4 | +254.1 |
| Median elapsed ms | 991.0 | 973.5 | -17.5 |
| P95 elapsed ms | 6,290 | 8,483 | +2,193 |
| Known input tokens | 188,279 | 215,825 | +27,546 |
| Known output tokens | 8,223 | 9,283 | +1,060 |
| Partial estimated equivalent (USD) | 0.05195504 | 0.06060998 | +0.00865494 |
| Distinct local tests | 100 | 113 | +13 |

New passes by ID — 1, 7, 9, 13, 27, 35. Lost passes — 28.

| Candidate failure category | IDs |
| --- | --- |
| missing preview | 2, 8, 36 |
| missing clarification | 4 |
| catalogue mismatch | 5, 15, 20, 29, 34 |
| stream or service | 6 |
| extra clarification | 22 |
| rate limit | 28 |

Only case 1 prepared and placed a cart. It went from a cart read and search to a verified preview followed by one separately authorized simulated placement. The baseline had no such sequence. The missing-preview failure count stayed at three because different cases failed. The other gains were on cases that did not place orders. A single checkout cannot establish general ordering reliability. The longer mean and higher P95 include provider throttling. No raw prompts or credentials are needed to audit these totals.
