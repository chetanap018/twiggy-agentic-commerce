# Submission draft for human review

- [Public source](https://github.com/chetanap018/twiggy-agentic-commerce)
- [Live application](https://twiggy-genie-web-ten.vercel.app) · [Reviewer test login](../README.md#reviewer-test-login)
- [API health](https://twiggy-genie-api-black.vercel.app/api/health)
- [Evaluation token instructions](../README.md#evaluators-and-external-clients) use `POST https://twiggy-genie-api-black.vercel.app/api/eval/token` with a JSON shopper profile.
- [Public MCP endpoint](https://twiggy-genie-api-black.vercel.app/mcp) accepts authenticated Streamable HTTP. Send a bearer issued for the test shopper. Opening the link in a browser without authentication does not exercise MCP.

## Three-line description

```text
Twiggy Genie helps shoppers find meals within their budget and dietary preferences, edit a live cart and track simulated delivery.
Groq powers the assistant. Express exposes 14 authenticated MCP tools backed by Neon PostgreSQL.
Shoppers review the exact order before checkout and approve twice above ₹2,000.
```

## Evaluation summary

The primary Groq 120B run attempted all 40 cases. There were 32 genuine model completions, five deterministic completions and three incomplete attempts. Eighteen model completions and all five deterministic cases passed for 23/40 overall. The automated checks found zero observed constraint violations. The main run placed no orders. A separate Gemini run placed one simulated order. Public desktop, mobile and external Inspector orders are outside these scores. A separate Groq 20B recovery run completed the three interrupted cases and passed one. Across both Groq runs, 35 distinct cases had real model completions and five were deterministic. Recovery results do not change the primary score.

## Evidence and remaining work

- [Production acceptance and deployment guide](DEPLOYMENT.md) covers the real Inspector, desktop and mobile flows. Do not send live account credentials, local logs or restricted data.
- [Current evaluation evidence](EVALUATIONS.md) separates genuine model completions, deterministic handling, incomplete cases and retries.
- [Rubric matrix](READINESS.md) covers the seven scored categories and bonuses. The hidden tasks and actual judge scores are unknown.
- [Five-minute demonstration](DEMO.md) and [58-question walkthrough](WALKTHROUGH.md) are rehearsal materials.
- [AI disclosure](AI_USAGE.md) requires the entrant's review. Verify the competition's latest declaration and recording instructions personally.
- Confirm the selected revision in [main CI runs](https://github.com/chetanap018/twiggy-agentic-commerce/actions/workflows/ci.yml?query=branch%3Amain). Maintain free model quotas, server health and database availability through judging. Recheck URLs and Inspector connectivity immediately before submitting.

No competition submission or declaration has been made.
