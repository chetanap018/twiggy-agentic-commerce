import { limiter } from "../limits.js";
import { Router } from "express";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import { pool } from "../../../../packages/db/client.js";
import { resolveIdentity } from "../../../../packages/db/auth.js";
import {
  action,
  claim,
  load,
  save,
  publicState,
  type Emit,
  type State,
} from "./state.js";
import { instrument, session, safe } from "./session.js";
import type { Attempt } from "./provider.js";
import { chat, model, configured, provider } from "./agent.js";
import { shop } from "./shop.js";
const timeout = z.coerce
  .number()
  .int()
  .min(1000)
  .max(100000)
  .parse(process.env.GENIE_TIMEOUT_MS ?? 60000);
const limit = z.coerce
  .number()
  .int()
  .min(1)
  .max(40)
  .parse(process.env.GENIE_MAX_TOOL_CALLS ?? 16);
export function genie(origin: string) {
  const r = Router();
  r.use((req, res, next) => {
    if (!res.locals.identity || req.headers.authorization !== undefined)
      return res.sendStatus(401);
    if (req.method !== "GET" && req.headers.origin !== origin)
      return res.sendStatus(403);
    next();
  });
  const owner = (id: unknown) => z.uuid().parse(id);
  r.get("/", async (_, res) => {
    const { rows } = await pool.query(
      "select id,state::jsonb->>'title' as title from conversations where user_id=$1 order by updated_at desc limit 50",
      [owner(res.locals.identity?.user_id)],
    );
    res.json({
      threads: rows,
      endpoint: process.env.MCP_ENDPOINT || "http://127.0.0.1:4000/mcp",
      configured: configured(),
    });
  });
  r.post("/", async (req, res) => {
    z.strictObject({}).parse(req.body);
    const {
      rows: [row],
    } = await pool.query(
      "insert into conversations(user_id,state) values($1,$2) returning id",
      [owner(res.locals.identity?.user_id), { title: "New conversation" }],
    );
    res.json(row);
  });
  r.get("/track/:order", async (req, res) => {
    const order_id = z.uuid().parse(req.params.order);
    const id = owner(res.locals.identity?.user_id);
    const stop = new AbortController();
    const deadline = Date.now() + 60000;
    res.on("close", () => stop.abort());
    res.set({ "Content-Type": "text/event-stream", "X-Accel-Buffering": "no" });
    res.flushHeaders();
    let last = "";
    try {
      await session(id, async (client) => {
        for (
          let i = 0;
          i < 24 && Date.now() < deadline && !stop.signal.aborted;
          i++
        ) {
          if (!(await resolveIdentity(req.cookies.sid, false))) break;
          const order = await client.call("track_order", { order_id });
          if (order.status !== last)
            res.write("data: " + JSON.stringify(order) + "\n\n");
          else res.write(": ping\n\n");
          last = order.status;
          if (["CANCELLED", "DELIVERED"].includes(last)) break;
          await delay(2500, undefined, { signal: stop.signal });
        }
      });
    } catch {
      if (!stop.signal.aborted) res.write("event: unavailable\ndata: {}\n\n");
    } finally {
      res.end();
    }
  });
  r.get("/:id", async (req, res) => {
    const found = await load(
      owner(res.locals.identity?.user_id),
      z.uuid().parse(req.params.id),
    );
    if (!found) return res.sendStatus(404);
    res.json({ ...publicState(found.s), history: found.history });
  });
  if (process.env.NODE_ENV === "production") {
    const chatOnly = (req: import("express").Request) =>
      req.body?.kind !== "chat";
    r.post(
      "/:id",
      limiter("chat", {
        windowMs: 60000,
        limit: 20,
        skip: chatOnly,
        keyGenerator: (_, res) => owner(res.locals.identity?.user_id),
      }),
      limiter("project", {
        windowMs: 60000,
        limit: 40,
        skip: chatOnly,
        keyGenerator: () => "project",
      }),
    );
  }
  r.post("/:id", async (req, res) => {
    const profile = res.locals.identity;
    if (!profile) return res.sendStatus(401);
    const id = z.uuid().parse(req.params.id),
      uid = profile.user_id;
    const a = action.parse(req.body);
    const found = await load(uid, id);
    if (!found) return res.sendStatus(404);
    const { s, history, original } = found;
    if (
      "handle" in a &&
      (!s.pending ||
        s.pending.handle !== a.handle ||
        a.kind !== s.pending.stage)
    )
      return res.sendStatus(409);
    const lease = await claim(uid, id, original, s);
    if (!lease) return res.sendStatus(409);
    const stop = new AbortController();
    res.on("close", () => stop.abort());
    const deadline = AbortSignal.timeout(timeout);
    const signal = AbortSignal.any([stop.signal, deadline]);
    res.set({
      "Content-Type": "application/x-ndjson",
      "X-Accel-Buffering": "no",
    });
    res.flushHeaders();
    const emit: Emit = (type, data) => {
      if (!res.destroyed) res.write(JSON.stringify({ type, data }) + "\n");
    };
    const start = Date.now(),
      traces: { ok?: boolean; ms?: number }[] = [];
    let text = "",
      failed = false,
      options: State["options"] | undefined,
      order: string | undefined;
    const metrics = {
      run_id: randomUUID(),
      conversation: id,
      provider,
      model,
      attempts: [] as Attempt[],
      connect_ms: 0,
      discovery_ms: 0,
      calls: 0,
      generation_ms: 0,
      first_event_ms: null as number | null,
      first_text_ms: null as number | null,
      usage: null,
      cost_usd: null,
    };
    const send: Emit = (type, data) => {
      metrics.first_event_ms ??= Date.now() - start;
      if (type === "delta" && typeof data === "string" && data.trim())
        metrics.first_text_ms ??= Date.now() - start;
      if (type === "options") options = s.options;
      if (type === "placed") order = s.order;
      emit(type, data);
    };
    const user =
      a.kind === "chat"
        ? a.text
        : a.kind === "browse"
          ? "Browse " + a.query
          : a.kind === "extra"
            ? "Approve high-value order"
            : a.kind === "confirm"
              ? "Confirm this order"
              : a.kind === "preview"
                ? "Review order"
                : a.kind === "cancel"
                  ? "Cancel order"
                  : "dish_id" in a
                    ? a.kind +
                      " " +
                      a.dish_id +
                      ("quantity" in a ? " × " + a.quantity : "")
                    : "Approval";
    const clean = (value: string) =>
      (profile.address
        ? value.replaceAll(profile.address, "[delivery address]")
        : value
      ).replace(/[\w.+-]+@[\w.-]+\.\w+/g, "[email]");
    const prompt = clean(user);
    if (!history.length) s.title = prompt.slice(0, 48);
    // Stop issuing model operations for this account after logout or expiry.
    const check = setInterval(() => {
      resolveIdentity(req.cookies.sid, false)
        .then((p) => {
          if (!p || p.user_id !== uid) stop.abort();
        })
        .catch(() => stop.abort());
    }, 5000);
    if (!("handle" in a)) s.pending = undefined;
    try {
      text = await session(uid, async (client) => {
        metrics.connect_ms = client.connect_ms;
        metrics.discovery_ms = client.discovery_ms;
        const call = instrument(client, signal, send, traces, limit);
        const store = shop(s, call, send, profile, req.cookies.sid, id);
        try {
          switch (a.kind) {
            case "chat":
              return await chat(
                prompt,
                s,
                history,
                profile,
                store,
                call,
                send,
                signal,
                metrics,
              );
            case "browse":
              return (await store.search({ q: a.query || undefined })).length
                ? "Here are available dishes that fit your preferences."
                : "No eligible matches. Try another dish or cuisine.";
            case "preview":
              await store.preview();
              return "Check your items and address before you confirm.";
            case "confirm":
            case "extra":
              return await store.approve(a, origin);
            case "cancel":
              await call("cancel_order", { order_id: a.order_id });
              return "Order cancelled.";
            default: {
              const { kind, ...args } = a;
              await store.edit(
                kind === "add"
                  ? "add_to_cart"
                  : kind === "set"
                    ? "update_cart_item"
                    : "remove_from_cart",
                args,
              );
              return "Your cart is updated.";
            }
          }
        } finally {
          if (store.uncertain && !signal.aborted)
            await store.view().catch(() => undefined);
        }
      });
      signal.throwIfAborted();
    } catch (e) {
      failed = true;
      s.pending = undefined;
      text = deadline.aborted
        ? "Request timed out. Check your cart and orders before trying again."
        : signal.aborted
          ? "Turn interrupted. Check cart and orders before retrying."
          : safe(e);
      send("error", text);
    }
    clearInterval(check);
    const report = {
      ...metrics,
      ms: Date.now() - start,
      tools: traces.length,
      successful: traces.filter((t) => t.ok).length,
      failed: traces.filter((t) => !t.ok).length,
      durations: traces.map((t) => t.ms),
      state: failed
        ? "failed"
        : order
          ? "placed"
          : (s.pending?.stage ??
            (text.endsWith("?") ? "clarification" : "complete")),
    };
    try {
      await save(
        uid,
        id,
        lease,
        s,
        prompt,
        { text, traces, options, order },
        report,
      );
      emit("done", report);
    } catch {
      emit("error", "Could not save. Check orders and cart before retrying.");
    }
    res.end();
  });
  return r;
}
