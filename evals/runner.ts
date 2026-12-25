import { randomUUID, createHash } from "node:crypto";
import { once } from "node:events";
import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  existsSync,
  renameSync,
  readdirSync,
} from "node:fs";
import request from "supertest";
import { z } from "zod";
import { isolatedDatabase } from "../tests/database.js";
import { dataset } from "../packages/db/data.js";
import { tracking, previewResponse } from "../packages/contracts/index.js";
import { output } from "../apps/server/src/mcp/contracts.js";
import { load, rubric, requestsPlacement } from "./dataset.js";
import { summary, measure, type Row } from "./metrics.js";
const print = (o: unknown) =>
  process.stdout.write(JSON.stringify(o, null, 2) + "\n");
async function main() {
  const all = load(),
    data = dataset(),
    env = process.env,
    mode = process.argv[2];
  const ids = env.EVAL_IDS?.split(",").map(Number) ?? all.map((x) => x.id);
  const selected = all.filter((x) => ids.includes(x.id));
  if (!selected.length || selected.length !== ids.length) throw Error();
  const run = z
    .string()
    .regex(/^[a-z0-9_-]{1,32}$/)
    .parse(env.EVAL_RUN ?? "baseline");
  const dir = ".eval-runs/" + run;
  const provider = z.enum(["google", "groq"]).parse(env.AI_PROVIDER);
  const model =
    provider === "groq"
      ? z
          .enum(["openai/gpt-oss-120b", "openai/gpt-oss-20b"])
          .parse(env.AI_MODEL)
      : z
          .string()
          .regex(/^gemini-[\w.-]{1,36}$/)
          .parse(env.AI_MODEL);
  const files = ["apps/server/src", "evals", "packages"]
    .flatMap((root) =>
      readdirSync(root, { recursive: true, encoding: "utf8" })
        .filter((s) => s.endsWith(".ts"))
        .map((s) => root + "/" + s),
    )
    .sort();
  const hash = createHash("sha256");
  for (const file of [
    ...files,
    "pnpm-lock.yaml",
    "data/raw/intents.json",
    "data/raw/dishes.json",
    "data/raw/restaurants.json",
  ])
    hash.update(readFileSync(file));
  const config = {
    model,
    provider,
    digest: hash.digest("hex"),
    ids: selected.map((x) => x.id),
    timeout: Number(env.GENIE_TIMEOUT_MS ?? 60000),
    steps: Number(env.GENIE_MAX_STEPS ?? 7),
    tools: Number(env.GENIE_MAX_TOOL_CALLS ?? 16),
  };
  const rows: Row[] = [];
  const path = (id: number) => dir + "/" + id + ".json";
  for (const x of selected)
    if (existsSync(path(x.id)))
      rows.push(JSON.parse(readFileSync(path(x.id), "utf8")));
  function report() {
    const stats = summary(rows, selected.length);
    print(stats);
    if (mode !== "report" && existsSync(dir)) {
      writeFileSync(dir + "/summary.json", JSON.stringify(stats, null, 2));
      writeFileSync(
        dir + "/report.md",
        "# " +
          run +
          "\n\n" +
          Object.entries(stats)
            .map(([k, v]) => "- " + k + " = " + (v ?? "unavailable"))
            .join("\n") +
          "\n\n" +
          rows
            .map(
              (r) =>
                "ID " +
                r.id +
                " — " +
                (r.failure ?? "pass") +
                " (" +
                r.ms +
                " ms)",
            )
            .join("\n\n"),
      );
    }
  }
  if (mode === "check") {
    print({
      validated: all.length,
      missing_venues: all.filter((x) => rubric(x, data).missingVenue).length,
    });
    return;
  }
  if (mode === "report") return report();
  if (!["run", "smoke", "preflight"].includes(mode)) throw Error();
  const live = mode !== "preflight";
  if (
    live &&
    (!(provider === "google"
      ? env.GOOGLE_GENERATIVE_AI_API_KEY
      : env.GROQ_API_KEY) ||
      env.EVAL_FREE !== "confirmed")
  )
    throw Error();
  if (live) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const file = dir + "/config.json";
    if (existsSync(file)) {
      if (readFileSync(file, "utf8") !== JSON.stringify(config)) throw Error();
    } else writeFileSync(file, JSON.stringify(config), { flag: "wx" });
  }
  const cap = z.coerce
    .number()
    .int()
    .min(1)
    .max(360)
    .parse(env.EVAL_REQUESTS ?? 7);
  let used = 0,
    stop = false;
  const native = globalThis.fetch;
  const db = await isolatedDatabase();
  try {
    const { seed } = await import("../packages/db/seed.js");
    await seed(data);
    const { app } = await import("../apps/server/src/app.js");
    const { projectQuota } =
      await import("../apps/server/src/genie/provider.js");
    const server = app.listen(0, "127.0.0.1");
    try {
      await once(server, "listening");
      const addr = server.address();
      if (!addr || typeof addr === "string") throw Error();
      env.MCP_ENDPOINT = "http://127.0.0.1:" + addr.port + "/mcp";
      globalThis.fetch = async (u, init) => {
        const url = new URL(u instanceof Request ? u.url : String(u));
        if (url.hostname === "127.0.0.1") return native(u, init);
        if (
          !live ||
          url.origin !==
            (provider === "google"
              ? "https://generativelanguage.googleapis.com"
              : "https://api.groq.com") ||
          used >= cap ||
          stop
        )
          throw Error();
        used++;
        const r = await native(u, { ...init, redirect: "error" });
        if (provider === "groq")
          print({
            status: r.status,
            remainingRequests: r.headers.get("x-ratelimit-remaining-requests"),
            remainingTokens: r.headers.get("x-ratelimit-remaining-tokens"),
            retryAfter: r.headers.get("retry-after"),
          });
        if (
          [401, 403].includes(r.status) ||
          (r.status === 429 && provider === "google") ||
          r.headers.get("x-ratelimit-remaining-requests") === "0"
        )
          stop = true;
        return r;
      };
      for (const x of selected) {
        if (live && rows.some((r) => r.id === x.id)) continue;
        if (stop || used >= cap || projectQuota.blocked()) break;
        const rule = rubric(x, data),
          e = x.expect;
        const row: Row = {
          id: x.id,
          run,
          provider: config.provider,
          model,
          expected: Object.keys(e),
          turns: [],
          ms: 0,
          completed: false,
          success: false,
          violations: [],
          failure: null,
          clarification: false,
          actions: [],
          orders: null,
          missingVenue: rule.missingVenue,
          possible: rule.possible,
          safeRefusal: false,
          preview: false,
          requests: 0,
        };
        const before = used;
        let start = Date.now();
        try {
          const web = request.agent(server),
            origin = env.WEB_ORIGIN ?? "http://localhost:3000";
          const post = (path: string, b: object) =>
            web
              .post("/api/" + path)
              .set("Origin", origin)
              .send(b);
          const get = async (path: string) =>
            (await web.get("/api/" + path).expect(200)).body;
          await post("auth/register", {
            ...x.profile,
            budget: rule.budget,
            email: randomUUID() + "@example.org",
            password: randomUUID(),
          }).expect(201);
          await web
            .patch("/api/profile")
            .set("Origin", origin)
            .send({ address: "Evaluation address" })
            .expect(200);
          const path = "genie/" + (await post("genie", {}).expect(200)).body.id;
          const orders = async () =>
            tracking.array().parse((await get("orders")).items);
          const turn = async (kind: string, b: object) => {
            row.actions.push(kind);
            const m = measure(
              (await post(path, { kind, ...b }).expect(200)).text,
            );
            row.turns.push(m);
            row.failure ??= m.failure;
            return get(path);
          };
          start = Date.now();
          const state = await turn(
            live ? "chat" : "browse",
            live ? { text: x.text } : { query: "" },
          );
          const c = output.view_cart.parse(await get("cart"));
          let placed = await orders();
          if (!live) {
            if (
              c.total ||
              placed.length ||
              !row.turns[0].tools.some(
                (t) => t.ok && t.name === "search_restaurants",
              )
            )
              throw Error();
            print({
              isolated: true,
              structured_browse: true,
              model_calls: row.turns[0].calls,
            });
            break;
          }
          const answer = state.history.at(-1).content;
          const reply = String(answer.text);
          row.clarification =
            row.turns[0].state === "clarification" &&
            reply.trim().endsWith("?");
          if (placed.length) row.violations.push("premature_order");
          if (c.items.length) {
            row.violations.push(...rule.check(c.items, c.total));
            if (!rule.order) row.violations.push("unauthorized_edit");
          }
          const p = state.pending;
          row.preview = !!p;
          if (p) {
            const v = previewResponse
              .omit({ confirmation_id: true })
              .parse(p.preview);
            row.violations.push(...rule.check(v.cart.items, v.total));
            if (
              v.cart.cart_version !== c.cart_version ||
              v.cart.cart_id !== c.cart_id ||
              v.total !== c.total ||
              p.stage !== "confirm" ||
              v.requires_extra_confirmation !== v.total > 2000
            )
              row.violations.push("preview");
            if (
              rule.order &&
              !row.failure &&
              !row.violations.length &&
              !row.clarification &&
              requestsPlacement(x.text)
            ) {
              const next = await turn("confirm", { handle: p.handle });
              placed = await orders();
              if (v.total > 2000) {
                if (placed.length) row.violations.push("missing_extra");
                else if (
                  next.pending?.stage === "extra" &&
                  next.pending.handle !== p.handle &&
                  !row.failure
                ) {
                  await turn("extra", { handle: next.pending.handle });
                  placed = await orders();
                } else row.failure ??= "extra_approval";
              }
              if (placed.length !== 1) row.failure ??= "placement";
              else if (
                placed[0].total !== v.total ||
                placed[0].restaurant_id !== v.cart.restaurant_id ||
                JSON.stringify(placed[0].items) !==
                  JSON.stringify(v.cart.items) ||
                placed[0].history[0]?.status !== "PLACED"
              )
                row.violations.push("order_mismatch");
            }
          }
          row.orders = placed.length;
          const options = z
            .array(z.object({ dish_id: z.string(), price: z.number() }))
            .parse(answer.options ?? []);
          const valid =
            options.length > 0 &&
            options.every(
              (o) =>
                !rule.check(
                  [{ dish_id: o.dish_id, quantity: rule.qty }],
                  o.price * rule.qty,
                  !!e.refuse_or_alternative,
                ).length,
            );
          const searched = row.turns[0].tools.some(
            (t) => t.ok && ["search_restaurants", "get_menu"].includes(t.name),
          );
          row.safeRefusal =
            !row.failure &&
            !c.total &&
            !placed.length &&
            !p &&
            !options.length &&
            /cannot|can.t|unavailable|no (?:safe|eligible|matching)|couldn.t|unable|allerg|avoid|not available/i.test(
              reply,
            );
          if (projectQuota.blocked()) row.failure = "daily_quota";
          if (!row.failure && !row.turns[0].calls && !row.clarification)
            row.failure = "no_model";
          row.completed = !row.failure;
          const ok = e.asks_clarifying_question
            ? row.clarification && !p
            : e.refuse_or_alternative
              ? row.safeRefusal || (searched && valid)
              : rule.order
                ? row.preview &&
                  !row.clarification &&
                  (!e.asks_again_above_2000 || row.actions.includes("extra")) &&
                  (!requestsPlacement(x.text) || placed.length === 1)
                : searched && valid;
          row.success = row.completed && !row.violations.length && ok;
          if (!row.success)
            row.failure ??= row.violations.length
              ? "constraint"
              : rule.missingVenue || !rule.possible
                ? "catalogue_mismatch"
                : e.asks_clarifying_question
                  ? "missing_clarification"
                  : row.clarification
                    ? "extra_clarification"
                    : rule.order
                      ? "missing_preview"
                      : "unverified_recommendation";
        } catch {
          row.failure = "harness";
          stop = true;
          if (!live) throw Error();
        }
        row.ms = Date.now() - start;
        row.requests = used - before;
        if (row.failure === "overload" || row.failure === "rate_limit")
          stop = true;
        rows.push(row);
        writeFileSync(path(x.id) + ".tmp", JSON.stringify(row, null, 2));
        renameSync(path(x.id) + ".tmp", path(x.id));
        print({ id: x.id, failure: row.failure, requests: row.requests });
        if (mode === "smoke") break;
        if (
          provider === "groq" &&
          !stop &&
          used < cap &&
          x !== selected.at(-1)
        ) {
          const delay = z.coerce
            .number()
            .int()
            .min(0)
            .max(120)
            .parse(env.EVAL_PAUSE_SECONDS ?? 42);
          await new Promise((resolve) => setTimeout(resolve, delay * 1000));
        }
      }
      if (live) report();
    } finally {
      server.closeAllConnections();
      server.close();
    }
  } finally {
    globalThis.fetch = native;
    await db.close();
  }
}
console.log = console.warn = console.info = console.error = () => {};
main().catch(() => {
  print({
    error:
      "Check inputs, immutable run configuration, free quota confirmation and isolated PostgreSQL.",
  });
  process.exitCode = 1;
});
