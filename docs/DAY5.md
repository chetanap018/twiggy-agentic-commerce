# Day 5 local handoff

**Not submission-ready.** Before the Day 5 commits, GitHub main and local HEAD matched 3dad6ec0a57c0d2597a7395776573e58cf2f7121 at inspection, with 22 commits across four dates. Day 5 was subsequently published at 9f7f06e. This document records the pre-publication review. See [readiness](READINESS.md) for current results. Sign-in controls and the development proxy are included. LAN addresses stay in ignored local configuration.

## Genuine provider evidence

The model metadata request returned 200 for google / gemini-3.6-flash with 1,048,576 input and 65,536 output limits. The user confirmed a free project. Metadata does not reveal remaining request or token quotas. See [model details and pricing](https://ai.google.dev/gemini-api/docs/models/gemini-3.6-flash), [AI Studio project limits](https://ai.google.dev/gemini-api/docs/rate-limits) and [Google AI SDK settings](https://ai-sdk.dev/providers/ai-sdk-providers/google-generative-ai). The application uses ai 7.1.18 with @ai-sdk/google 4.0.148, minimal thinking for the primary model and 650 output tokens per generation. AI_PROVIDER selects google or groq for the application. Set AI_MODEL and the corresponding server key. The official runner remains Google-only. There is no automatic fallback.

| Synthetic checkout | Before | After |
|---|---:|---:|
| Deadline | 60 s | 95 s |
| Chat elapsed | 60,021 ms | 55,032 ms |
| First server event | 90 ms | 71 ms |
| Completed generation time | 43,166 ms | 54,762 ms |
| MCP connect / discovery | 61 / 25 ms | 46 / 21 ms |
| Model steps started | 3 | 2 |
| MCP operations | 4 | 7 |
| Outcome | Timeout after addition | Verified ₹280 preview, zero orders |

Before, generation three did not finish. Two completed steps reported 5,441 input and 108 output tokens. After, the same reported counts covered the whole chat, zero cache reads or reasoning tokens reported, $0.00448575 paid equivalent. No streamed assistant text on the successful preview path. The trusted preview card supplies the response. MCP timings in order were view_cart 95 ms, search_restaurants 13, get_menu 17, add_to_cart 15, view_cart 7, get_menu 5 and preview_order 14. Explicit subsequent confirmation took 111 ms including place_order at 84 ms and zero additional model calls. The order list showed one order and cart cleared. The extra reads verify current facts. No raw credentials were logged.

The original failure exposed an unnecessary model round trip under slow service. After at least 15 seconds of generation, a qualifying explicit single-item order from an empty cart can go straight from validated addition to verified preview. The slow-step scripted regression checks two steps and zero orders. A fresh genuine user succeeded with the revised approach and a longer timeout. No causal speedup is established. The successful interaction missed the 15–20 second target. No comparison with fast quota errors is valid. The measured system and tool definitions used 2,532 and 6,861 bytes. The two successful request bodies were 10,333 and 11,462 bytes. Discovery is relatively small. Cart display and unambiguous numeric single-line quantity edits now avoid model generation. The production app still defaults to 60 seconds unless configured.

[Official results](EVALUATIONS.md) cover 5 attempts, one completed clarification and zero official checkouts. Three timeouts and HTTP 429 daily quota prevented meaningful coverage. The first official case also encountered 503. Original failures are preserved. Search-only duplicate calls, long generation and limited free daily capacity remain material. No new live high-value, full Hinglish, replacement, refusal or tracking-stream verification is claimed.

## Provider decision

Keep Google until the user chooses otherwise. Actual Gemini tool use and a normal checkout succeeded. Reliability is insufficient for a single uninterrupted run. A minimum of 80 requests at two generations per case already exceeds many free allocations. Google limits vary by project. Confirm the current allowance in AI Studio after Pacific midnight. No provider availability through January 31 is guaranteed.

[Groq Llama 3.3 70B](https://console.groq.com/docs/model/llama-3.3-70b-versatile) advertises tool use, 131,072 context, 32,768 output and about 280 tokens/s. Decode rate cannot predict task latency. Its [AI SDK adapter](https://ai-sdk.dev/providers/ai-sdk-providers/groq), [limits](https://console.groq.com/docs/rate-limits) and pricing require an authorized project and fresh conformance checks. [OpenRouter free models](https://openrouter.ai/docs/api/reference/limits) have model-dependent schemas, context and speed. A 50-request daily allocation would not cover the illustrative 80 requests. The application includes a Groq adapter. Neither alternative has live benchmark evidence. Do not share catalogue details with a new processor without authorization. A future switch must use the same MCP and approval controls, record actual provider and start only after inspecting durable state.

## Evidence boundaries

- PostgreSQL development readback matched the original 120 restaurants, 3,000 dishes, six cities and the first three migration hashes. Migration 0003 for shared limits is pending on development. No orphan or field mismatch. Test and evaluation data used separate temporary schemas on twiggy_test. Production remains unverified.
- Official SDK 2.6.0 used independent Node processes on loopback with both 2025-11-25 and 2026-07-28, 14 tools and simulated order lifecycle checks. Public endpoint unavailable. [Deployment steps](DEPLOYMENT.md) cover local file uploads and HTTPS acceptance.
- Desktop and mobile browser checks use a scripted model. Dictation hardware remains manual. Allow the microphone, dictate a short request, edit the draft, verify no submission until Send, then check Listen in English and Hindi, Stop, Mute and fallback with permission denied. Voice never constitutes approval.
- Memory reads actual owner history and excludes cancellations. Menu checks enforce current restrictions. Local hour uses Asia/Kolkata. Meal relevance is model-dependent. SSE and persisted lifecycle have local coverage. Public reconnection and cold starts are unverified.
- See [review](REVIEW.md), [AI disclosure](AI_USAGE.md), [walkthrough](WALKTHROUGH.md) and [readiness draft](SUBMISSION.md).

## Final local checks

Frozen install, private data validation, lint, typecheck, 19 unit tests, 77 PostgreSQL integration tests, repeat with TEST_UPGRADE=1, production build, one Playwright test and git diff --check passed. This is 97 distinct tests including the previous 95. The subsequent hosted Day 5 run passed all 97 tests. The verifier, independent SDK process and staging builds were also exercised locally. Never upload a staging copy after building into it. Generate a clean one.
