// Offline, read-only view of one run. Do not combine or overwrite historical runs.
import { readFileSync, existsSync } from "node:fs";
import { z } from "zod";
import { summary, type Row } from "../evals/metrics.js";

const run = z
  .string()
  .regex(/^[a-z0-9_-]{1,32}$/)
  .parse(process.argv[2]);
const dir = ".eval-runs/" + run;
const { ids, model, provider } = z
  .object({
    ids: z.array(z.number().int().positive()).min(1).max(40),
    model: z.string().regex(/^[a-zA-Z0-9./_-]+$/),
    provider: z.enum(["google", "groq"]),
  })
  .parse(JSON.parse(readFileSync(dir + "/config.json", "utf8")));
if (new Set(ids).size !== ids.length) throw Error("Duplicate case ID");
const rows: Row[] = [];
for (const id of ids) {
  const file = dir + "/" + id + ".json";
  if (!existsSync(file)) continue;
  const r: Row = JSON.parse(readFileSync(file, "utf8"));
  if (
    r.run !== run ||
    r.id !== id ||
    r.provider !== provider ||
    r.model !== model ||
    (r.success && !r.completed)
  )
    throw Error("Inconsistent case metadata");
  rows.push(r);
}
const genuine = rows.filter(
  (r) =>
    r.requests > 0 &&
    r.turns.some(
      (t) => t.calls > 0 && t.attempts.some((a) => a.status === 200),
    ),
);
const failures = new Map<string, number>();
for (const r of rows) {
  if (r.failure) failures.set(r.failure, (failures.get(r.failure) ?? 0) + 1);
}
console.log(
  JSON.stringify(
    {
      run,
      provider,
      model,
      ...summary(rows, ids.length),
      total_tools: rows.flatMap((r) => r.turns.flatMap((t) => t.tools)).length,
      total_requests: rows.reduce((n, r) => n + r.requests, 0),
      cases_with_cart_add: rows.filter((r) =>
        r.turns.some((t) =>
          t.tools.some((tool) => tool.name === "add_to_cart" && tool.ok),
        ),
      ).length,
      previews: rows.filter((r) => r.preview).length,
      placements_after_confirmation: rows.filter(
        (r) =>
          r.preview &&
          r.actions.includes("confirm") &&
          r.orders === 1 &&
          !r.violations.length,
      ).length,
      orders: rows.reduce((n, r) => n + (r.orders ?? 0), 0),
      failures: Object.fromEntries(failures),
      no_request_completions: rows.filter(
        (r) => r.completed && r.requests === 0,
      ).length,
      model_completions: genuine.filter((r) => r.completed).length,
      model_passes: genuine.filter((r) => r.success).length,
      model_success_ms: summary(genuine.filter((r) => r.success)).avg_ms,
      model_completed_ms: summary(genuine.filter((r) => r.completed)).avg_ms,
    },
    null,
    2,
  ),
);
