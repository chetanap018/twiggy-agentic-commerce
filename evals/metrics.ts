import { z } from "zod";
import { output } from "../apps/server/src/mcp/contracts.js";
const counts = z.object({
  input: z.number().optional(),
  output: z.number().optional(),
  cache: z.number().optional(),
  reasoning: z.number().optional(),
});
const time = z.number().nullable();
const done = z.object({
  generation_ms: z.number(),
  first_event_ms: time,
  first_text_ms: time,
  ms: z.number(),
  calls: z.number(),
  connect_ms: z.number(),
  discovery_ms: z.number(),
  cost_usd: time,
  attempts: z.array(z.object({ status: z.number(), headers_ms: z.number() })),
  state: z.enum([
    "complete",
    "clarification",
    "confirm",
    "extra",
    "placed",
    "failed",
  ]),
  usage: counts
    .extend({
      partial: z.boolean().optional(),
      completed: z
        .array(counts.extend({ cost: z.number().nullable().optional() }))
        .optional(),
    })
    .nullable(),
});
const trace = z.object({
  name: z.enum(Object.keys(output) as [string, ...string[]]),
  ok: z.boolean(),
  ms: z.number(),
});
export function measure(body: string) {
  const events = z
    .array(z.object({ type: z.string(), data: z.unknown() }))
    .parse(
      body
        .trim()
        .split("\n")
        .map((s) => JSON.parse(s)),
    );
  const m = done.parse(events.find((e) => e.type === "done")?.data);
  const tools = events
    .filter((e) => e.type === "trace")
    .map((e) => trace.parse(e.data));
  const errors = events
    .filter((e) => e.type === "error")
    .map((e) => String(e.data))
    .join();
  const status = m.attempts.at(-1)?.status;
  const failure =
    m.state !== "failed"
      ? null
      : /daily quota/i.test(errors)
        ? "daily_quota"
        : /timed out/i.test(errors)
          ? "provider_or_turn_timeout"
          : status === 429
            ? "rate_limit"
            : status === 503
              ? "overload"
              : status && status >= 400
                ? "provider_http"
                : tools.some((t) => !t.ok)
                  ? "backend_policy"
                  : "stream_or_service";
  return { ...m, tools, failure };
}
export type Row = {
  id: number;
  run: string;
  model: string;
  provider: string;
  expected: string[];
  turns: ReturnType<typeof measure>[];
  ms: number;
  completed: boolean;
  success: boolean;
  violations: string[];
  failure: string | null;
  clarification: boolean;
  actions: string[];
  orders: number | null;
  missingVenue: boolean;
  possible: boolean;
  safeRefusal: boolean;
  preview: boolean;
  requests: number;
};
const sum = (xs: (number | undefined | null)[]) =>
  xs.some((x) => x != null)
    ? xs.reduce<number>((s, x) => s + (x ?? 0), 0)
    : null;
const avg = (xs: number[]) =>
  xs.length ? xs.reduce((a, b) => a + b) / xs.length : null;
export function summary(rows: Row[], intended = 40) {
  const complete = rows.filter((r) => r.completed),
    wins = rows.filter((r) => r.success),
    bad = rows.filter((r) => r.violations.length);
  const turns = rows.flatMap((r) => r.turns),
    usages = turns.flatMap(
      (t) => t.usage?.completed ?? (t.usage ? [t.usage] : []),
    );
  const partial = rows.some(
    (r) =>
      r.failure === "harness" ||
      r.turns.some((t) => t.calls && t.cost_usd === null),
  );
  const costs = turns.flatMap(
    (t) => t.usage?.completed?.map((u) => u.cost) ?? [t.cost_usd],
  );
  const durations = rows.map((r) => r.ms).sort((a, b) => a - b);
  const ratio = (n: number, d: number) => (d ? n / d : null);
  const blocked = rows.filter((r) =>
    /quota|rate_limit|overload|provider_http/.test(r.failure ?? ""),
  );
  return {
    supplied: 40,
    intended,
    attempted: rows.length,
    completed: complete.length,
    successful: wins.length,
    failed: rows.length - wins.length,
    provider_blocked: blocked.length,
    not_run: intended - rows.length,
    success_intended: ratio(wins.length, intended),
    success_attempted: ratio(wins.length, rows.length),
    success_completed: ratio(wins.length, complete.length),
    observed_violations: bad.length,
    violation_per_attempt: ratio(bad.length, rows.length),
    avg_tools_attempted: avg(
      rows.map((r) => r.turns.flatMap((t) => t.tools).length),
    ),
    avg_ms: avg(durations),
    median_ms: avg(
      durations.slice(
        Math.floor((rows.length - 1) / 2),
        Math.floor(rows.length / 2) + 1,
      ),
    ),
    p95_ms:
      rows.length >= 20 ? durations[Math.ceil(rows.length * 0.95) - 1] : null,
    success_avg_ms: avg(wins.map((r) => r.ms)),
    blocked_avg_ms: avg(blocked.map((r) => r.ms)),
    input: sum(usages.map((u) => u.input)),
    output: sum(usages.map((u) => u.output)),
    cost_usd: sum(costs),
    partial,
    avg_completed_usd:
      complete.length &&
      complete.every((r) =>
        r.turns.every((t) => !t.calls || t.cost_usd != null),
      )
        ? avg(
            complete.map((r) =>
              r.turns.reduce((s, t) => s + (t.cost_usd ?? 0), 0),
            ),
          )
        : null,
  };
}
