import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { MockLanguageModelV4 } from "ai/test";
import { afterAll, vi } from "vitest";
import { isolatedDatabase } from "./database.js";
import { fixture } from "./fixtures.js";
export const script: (string | [string, object] | { truncated: string })[] = [];
export const prompts: string[] = [];
export const mock = new MockLanguageModelV4({
  doStream: async ({ prompt, tools }) => {
    prompts.push(JSON.stringify({ prompt, tools }));
    const step = script.shift();
    if (!step) throw Error("Scripted outage");
    const id = randomUUID();
    return {
      stream: new ReadableStream({
        start(c) {
          c.enqueue({ type: "stream-start", warnings: [] });
          if (!Array.isArray(step)) {
            c.enqueue({ type: "text-start", id });
            c.enqueue({
              type: "text-delta",
              id,
              delta: typeof step === "string" ? step : step.truncated,
            });
            c.enqueue({ type: "text-end", id });
          } else
            c.enqueue({
              type: "tool-call",
              toolCallId: id,
              toolName: step[0],
              input: JSON.stringify(step[1]),
            });
          c.enqueue({
            type: "finish",
            finishReason: {
              unified:
                typeof step === "string"
                  ? "stop"
                  : Array.isArray(step)
                    ? "tool-calls"
                    : "length",
              raw: undefined,
            },
            usage: {
              inputTokens: {
                total: undefined,
                cacheRead: undefined,
                cacheWrite: undefined,
                noCache: undefined,
              },
              outputTokens: {
                total: undefined,
                text: undefined,
                reasoning: undefined,
              },
            },
          });
          c.close();
        },
      }),
    };
  },
});
export async function harness(
  origin: string,
  provider: "google" | "groq" = "google",
) {
  const { pool, close } = await isolatedDatabase();
  vi.stubEnv("AI_PROVIDER", provider);
  vi.stubEnv(
    "AI_MODEL",
    provider === "groq" ? "openai/gpt-oss-120b" : "gemini-3.6-flash",
  );
  vi.stubEnv("GROQ_API_KEY", "mock-only");
  vi.stubEnv("WEB_ORIGIN", origin);
  vi.stubEnv("MCP_RATE", "2000");
  vi.stubEnv("RATE_LIMIT", "2000");
  vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "mock-only");
  vi.doMock("@ai-sdk/google", () => ({
    createGoogle: () => ({ chat: () => mock }),
  }));
  const { app } = await import("../apps/server/src/app.js");
  const { seed } = await import("../packages/db/seed.js");
  await seed(fixture);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const addr = server.address();
  if (!addr || typeof addr === "string") throw Error();
  const url = "http://127.0.0.1:" + addr.port;
  vi.stubEnv("MCP_ENDPOINT", url + "/mcp");
  afterAll(async () => {
    server.closeAllConnections();
    server.close();
    await close();
    vi.unstubAllEnvs();
  });
  return { app, pool, url };
}
