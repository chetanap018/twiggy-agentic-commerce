import { setTimeout as sleep } from "node:timers/promises";

const pacific = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Los_Angeles",
});
export type Attempt = {
  status: number;
  headers_ms: number;
  backoff_ms?: number;
};

// One project and model per server process. A confirmed daily limit is shared
// across turns, while the retry allowance is local to a single turn.
export function quotaGate() {
  let blockedDay = "";
  return {
    blocked: () => blockedDay === pacific.format(Date.now()),
    observe: async (response: Response) => {
      if (response.status !== 429) return;
      const detail = await response
        .clone()
        .text()
        .catch(() => "");
      if (/per[ _-]?day|daily|\bRPD\b/i.test(detail))
        blockedDay = pacific.format(Date.now());
    },
  };
}
export const projectQuota = quotaGate();

// Only replay a rejected, buffered Gemini generation request. This wrapper
// is never installed on the MCP client, the browser or any commerce route.
export function generationFetch(
  signal: AbortSignal,
  attempts: Attempt[],
  gate = projectQuota,
  send = globalThis.fetch,
): typeof fetch {
  let retries = 0;
  return async (url, init) => {
    const abort = init?.signal
      ? AbortSignal.any([signal, init.signal])
      : signal;
    for (;;) {
      abort.throwIfAborted();
      if (gate.blocked()) return new Response("{}", { status: 429 });
      const start = Date.now();
      const response = await send(url, { ...init, signal: abort });
      const attempt: Attempt = {
        status: response.status,
        headers_ms: Date.now() - start,
      };
      attempts.push(attempt);
      await gate.observe(response);
      if (
        response.status !== 503 ||
        retries >= 2 ||
        typeof init?.body !== "string" ||
        init.method !== "POST" ||
        url instanceof Request
      )
        return response;
      const retryAfter = response.headers.get("retry-after");
      const seconds = Number(retryAfter);
      if (retryAfter && (!Number.isFinite(seconds) || seconds > 5))
        return response;
      const delay =
        Math.max(500 * 2 ** retries, seconds * 1000) +
        Math.floor(Math.random() * 250);
      retries++;
      attempt.backoff_ms = delay;
      await response.body?.cancel();
      await sleep(delay, undefined, { signal: abort });
    }
  };
}
