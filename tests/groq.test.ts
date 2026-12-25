import { randomUUID } from "node:crypto";
import { test, expect, vi } from "vitest";
import request from "supertest";
import { harness } from "./harness.js";
import { measure } from "../evals/metrics.js";
const origin = "http://localhost:3000";
const { app, url } = await harness(origin, "groq");

test("Groq SDK streams a scripted tool request through real local MCP and measures token usage", async () => {
  const web = request.agent(app);
  const post = (path: string, data: object) =>
    web
      .post("/api/" + path)
      .set("Origin", origin)
      .send(data);
  await post("auth/register", {
    email: randomUUID() + "@example.org",
    password: randomUUID(),
    diet: "veg",
    allergens: [],
    city: "Bengaluru",
    budget: 500,
  }).expect(201);
  const id = (await post("genie", {}).expect(200)).body.id;
  const native = globalThis.fetch;
  let calls = 0;
  const bodies: unknown[] = [];
  vi.stubGlobal(
    "fetch",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const dest = new URL(
        input instanceof Request ? input.url : String(input),
      );
      if (dest.origin === url) return native(input, init);
      if (dest.href !== "https://api.groq.com/openai/v1/chat/completions")
        throw Error("unexpected destination");
      bodies.push(JSON.parse(String(init?.body)));
      const search = ++calls === 1;
      const delta = search
        ? {
            tool_calls: [
              {
                index: 0,
                id: "call_1",
                type: "function",
                function: { name: "search_restaurants", arguments: "{}" },
              },
            ],
          }
        : { content: "Choose a dish." };
      const chunk = {
        choices: [
          { index: 0, delta, finish_reason: search ? "tool_calls" : "stop" },
        ],
        x_groq: {
          usage: {
            prompt_tokens: 100,
            completion_tokens: 10,
            total_tokens: 110,
          },
        },
      };
      return new Response(
        "data: " + JSON.stringify(chunk) + "\n\ndata: [DONE]\n\n",
        { headers: { "Content-Type": "text/event-stream" } },
      );
    },
  );
  try {
    const result = measure(
      (
        await post("genie/" + id, { kind: "chat", text: "Find lunch" }).expect(
          200,
        )
      ).text,
    );
    expect(result.failure).toBeNull();
    expect(calls).toBe(2);
    expect(bodies[0]).toMatchObject({
      model: "openai/gpt-oss-120b",
      parallel_tool_calls: false,
      reasoning_effort: "low",
    });
    expect(result.tools.map((t) => t.name)).toEqual([
      "view_cart",
      "search_restaurants",
    ]);
    expect(result.attempts.map((t) => t.status)).toEqual([200, 200]);
    expect(result.usage).toMatchObject({ input: 200, output: 20 });
    expect(result.cost_usd).toBeCloseTo(0.0000802, 8);
  } finally {
    vi.unstubAllGlobals();
  }
});
