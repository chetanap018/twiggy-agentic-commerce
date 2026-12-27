import { beforeEach, expect, test, vi } from "vitest";
import request from "supertest";
import { randomUUID } from "node:crypto";
import { harness, script, prompts } from "./harness.js";
const origin = "http://localhost:3000";
const { app, pool } = await harness(origin);
beforeEach(() => {
  script.length = prompts.length = 0;
});
async function account() {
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
    allergens: ["peanut"],
    city: "Bengaluru",
    budget: 4000,
  }).expect(201);
  const profile = (data: object) =>
    web.patch("/api/profile").set("Origin", origin).send(data).expect(200);
  await profile({ address: "Private test address" });
  const path = "genie/" + (await post("genie", {}).expect(200)).body.id;
  const run = (data: object) => post(path, data);
  const read = async () => (await web.get("/api/" + path).expect(200)).body;
  const prepare = async (quantity = 1) => {
    await run({ kind: "browse", query: "" }).expect(200);
    await run({ kind: "add", dish_id: "D9001", quantity }).expect(200);
    await run({ kind: "preview" }).expect(200);
    return (await read()).pending.handle;
  };
  return { web, run, read, prepare, post, path, profile };
}
test("scripted model uses real MCP, streams safe results and cannot approve", async () => {
  const a = await account();
  script.push("What would you like?");
  const greeting = await a.run({ kind: "chat", text: "hello" }).expect(200);
  expect(greeting.text).toContain('"type":"delta"');
  script.push(
    ["search_restaurants", { diet: "nonveg" }],
    ["add_to_cart", { dish_id: "D9001" }],
    ["preview_order", {}],
  );
  const r = await a
    .run({ kind: "chat", text: "Order the millet under ₹500" })
    .expect(200);
  expect(prompts).toHaveLength(4);
  expect(r.text).toContain('"type":"preview"');
  expect(r.text).not.toMatch(/confirmation_id|Bearer |Moon Station|sealed/);
  expect(prompts.join("")).not.toMatch(
    /confirmation_id|Private test address|Moon Station|Bearer |place_order|approve_extra/,
  );
  expect((await a.web.get("/api/orders")).body.items).toHaveLength(0);
  const pending = (await a.read()).pending;
  script.push("Which change would you like?");
  const clarification = await a
    .run({ kind: "chat", text: "yes, but change it" })
    .expect(200);
  expect(clarification.text).toContain("clarification");
  await a.run({ kind: "confirm", handle: pending.handle }).expect(409);
  expect(
    (await pool.query("select count(*) from mcp_tokens")).rows[0].count,
  ).toBe("0");
});
test("scripted model retains strict total through follow-up, replacement and no matches", async () => {
  const a = await account();
  script.push(
    ["search_restaurants", {}],
    ["add_to_cart", { dish_id: "D9001" }],
    "Added.",
  );
  await a.run({ kind: "chat", text: "Add millet under ₹600" });
  expect((await a.read()).rules.budget).toBe(599);
  script.push(
    ["update_cart_item", { dish_id: "D9001", quantity: 2 }],
    "Over budget.",
  );
  expect(
    (await a.run({ kind: "chat", text: "Isko do kar do." })).text,
  ).toContain("0 matches");
  expect((await a.web.get("/api/cart")).body.total).toBe(300);
  script.push(
    [
      "replace_cart_item",
      { dish_id: "D9004", old_dish_id: "D9001", quantity: 1 },
    ],
    "Updated.",
  );
  await a.run({ kind: "chat", text: "Swap it for dairy loaf" });
  expect((await a.web.get("/api/cart")).body.total).toBe(350);
  script.push(["search_restaurants", { max_eta: 1 }], "Nothing fits.");
  expect(
    (await a.run({ kind: "chat", text: "within 1 minute" })).text,
  ).toContain("0 matches");
});
test("browser approval is owner scoped, strictly typed and single use under concurrency", async () => {
  const a = await account(),
    b = await account();
  const handle = await a.prepare();
  const approval = { kind: "confirm", handle };
  await b.web.get("/api/" + a.path).expect(404);
  await b.post(a.path, approval).expect(404);
  await b.run(approval).expect(409);
  await a.run({ ...approval, approved: true }).expect(400);
  await a.run({ kind: "chat", text: "yes", history: [] }).expect(400);
  const attempts = await Promise.all([a.run(approval), a.run(approval)]);
  expect(attempts.map((r) => r.status).sort()).toEqual([200, 409]);
  await a.run(approval).expect(409);
  expect((await a.web.get("/api/orders")).body.items).toHaveLength(1);
});
test("cart, profile and expiry changes prevent stale approvals", async () => {
  const a = await account();
  const handle = await a.prepare();
  await a.run({ kind: "set", dish_id: "D9001", quantity: 2 });
  await a.run({ kind: "confirm", handle }).expect(409);
  await a.run({ kind: "preview" });
  const key = (await a.read()).pending.handle;
  await a.profile({ budget: 800 });
  expect((await a.run({ kind: "confirm", handle: key })).text).toContain(
    "PROFILE_CHANGED",
  );
  await a.run({ kind: "preview" });
  const expired = (await a.read()).pending.handle;
  await pool.query(
    "update conversations set state=jsonb_set(state::jsonb,'{pending,preview,expires_at}',to_jsonb('2001-01-01T00:00:00.000Z'::text))::text where id=$1",
    [a.path.split("/")[1]],
  );
  expect((await a.run({ kind: "confirm", handle: expired })).text).toContain(
    "expired",
  );
  expect((await a.web.get("/api/orders")).body.items).toHaveLength(0);
});
test("above ₹2000 needs a separate browser action while exactly ₹2000 does not", async () => {
  const a = await account();
  const handle = await a.prepare(7);
  await a.run({ kind: "extra", handle }).expect(409);
  await a.run({ kind: "confirm", handle }).expect(200);
  expect((await a.web.get("/api/orders")).body.items).toHaveLength(0);
  const next = (await a.read()).pending;
  expect(next.stage).toBe("extra");
  expect((await a.run({ kind: "extra", handle: next.handle })).text).toContain(
    '"type":"placed"',
  );
  await a.run({ kind: "browse", query: "" });
  await a.run({ kind: "add", dish_id: "D9001", quantity: 2 });
  await a.run({ kind: "add", dish_id: "D9004", quantity: 4 });
  await a.run({ kind: "preview" });
  const p = (await a.read()).pending;
  expect(p.preview.total).toBe(2000);
  expect((await a.run({ kind: "confirm", handle: p.handle })).text).toContain(
    '"type":"placed"',
  );
});
test("scripted outage, bounded execution and recovery", async () => {
  const a = await account();
  expect((await a.run({ kind: "chat", text: "hello" })).text).toContain(
    '"type":"error"',
  );
  for (let i = 0; i < 15; i++) script.push(["view_cart", {}]);
  await a.run({ kind: "chat", text: "check cart" });
  expect(prompts.length).toBeLessThanOrEqual(8);
  expect((await a.run({ kind: "browse", query: "millet" })).text).toContain(
    "Quiet millet",
  );
});
test("scripted tool calls cannot erase an unrelated item or inject credentials", async () => {
  const a = await account();
  await a.prepare();
  await a.run({ kind: "chat", text: "Bearer " + "x".repeat(43) }).expect(400);
  script.push(
    ["remove_from_cart", { dish_id: "D9001" }],
    "Review your options.",
  );
  await a.run({
    kind: "chat",
    text: "Show me more places near Private test address",
  });
  expect((await a.web.get("/api/cart")).body.total).toBe(300);
  expect(prompts.join("")).not.toContain("Private test address");
  script.push(
    ["search_restaurants", { diet: "nonveg", allergens: [] }],
    ["add_to_cart", { dish_id: "D9003" }],
    "No eligible prawn.",
  );
  await a.run({ kind: "chat", text: "Add prawns" });
  expect((await a.web.get("/api/cart")).body.total).toBe(300);
});
test("scripted bilingual tool calls respect limits and memory excludes cancelled orders", async () => {
  const a = await account();
  script.push(["search_restaurants", {}], "Koi match nahi.");
  expect(
    (
      await a.run({
        kind: "chat",
        text: "Mujhe 250 rupees ke andar spicy veg food chahiye.",
      })
    ).text,
  ).toContain("0 matches");
  expect((await a.read()).rules.budget).toBe(250);
  const b = await account();
  const handle = await b.prepare();
  await b.run({ kind: "confirm", handle });
  const order_id = (await b.read()).order;
  script.push(["recent_orders", {}], "Millet.");
  await b.run({ kind: "chat", text: "What did I order last time?" });
  expect(prompts.at(-1)).toContain("D9001");
  expect(prompts.at(-1)).toContain("frequent");
  await b.run({ kind: "cancel", order_id });
  script.push(["recent_orders", {}], "What do you like?");
  await b.run({ kind: "chat", text: "My usual" });
  expect(prompts.at(-1)).toContain('"purchases":[]');
});
test("abort and call ceiling stop additional operations on a live MCP connection", async () => {
  const a = await account();
  const { session, instrument } =
    await import("../apps/server/src/genie/session.js");
  const uid = (await a.web.get("/api/profile")).body.user_id;
  await session(uid, async (client) => {
    const abort = new AbortController();
    const traces: object[] = [];
    const run = instrument(client, abort.signal, () => {}, traces, 1);
    await run("view_cart", {});
    await expect(run("add_to_cart", { dish_id: "D9001" })).rejects.toThrow(
      "limit",
    );
    abort.abort();
    await expect(
      instrument(
        client,
        abort.signal,
        () => {},
        traces,
        5,
      )("add_to_cart", { dish_id: "D9001" }),
    ).rejects.toThrow();
    expect(traces).toHaveLength(1);
  });
  expect((await a.web.get("/api/cart")).body.total).toBe(0);
});
test("ambiguous quantity asks one question without tools that write", async () => {
  const a = await account();
  const r = await a.run({ kind: "chat", text: "Make it two." });
  expect(r.text).toContain("Which dish should I change?");
  expect(r.text).not.toContain("add_to_cart");
  expect(prompts).toHaveLength(0);
});

test("a placement prohibition does not negate an explicitly requested cart addition", async () => {
  const a = await account();
  script.push(
    ["search_restaurants", {}],
    ["add_to_cart", { dish_id: "D9001" }],
    "Added.",
  );
  await a
    .run({
      kind: "chat",
      text: "Add one Quiet millet. Do not place the order.",
    })
    .expect(200);
  expect((await a.web.get("/api/cart")).body.total).toBe(300);
  script.push(["add_to_cart", { dish_id: "D9001" }], "No changes.");
  await a
    .run({ kind: "chat", text: "Don't add another serving. Show my cart." })
    .expect(200);
  expect((await a.web.get("/api/cart")).body.total).toBe(300);
  expect((await a.web.get("/api/orders")).body.items).toHaveLength(0);
});
test("a unique partial item name authorizes only the matching replacement", async () => {
  const a = await account();
  await a.prepare();
  await a.run({ kind: "add", dish_id: "D9004", quantity: 1 });
  const replace = (old: string) =>
    script.push(
      [
        "replace_cart_item",
        { dish_id: "D9004", old_dish_id: old, quantity: 1 },
      ],
      "Checked.",
    );
  replace("D9004");
  await a.run({ kind: "chat", text: "Swap the millet for another dairy loaf" });
  expect((await a.web.get("/api/cart")).body.items).toHaveLength(2);
  replace("D9001");
  await a.run({
    kind: "chat",
    text: "Swap the millet for another serving of the other item",
  });
  expect((await a.web.get("/api/cart")).body.total).toBe(700);
});

test("quantity references require a unique target and absolute edits cannot increment", async () => {
  const a = await account();
  const r = await a.run({
    kind: "chat",
    text: "Could you double that serving please?",
  });
  expect(r.text).toContain("Which dish should I change?");
  expect(prompts).toHaveLength(0);
  await a.prepare();
  script.push(
    ["add_to_cart", { dish_id: "D9001", quantity: 2 }],
    "Check your cart.",
  );
  await a.run({ kind: "chat", text: "Make it two." });
  expect((await a.web.get("/api/cart")).body.total).toBe(300);
  script.push(
    ["update_cart_item", { dish_id: "D9001", quantity: 2 }],
    "Changed.",
  );
  await a.run({ kind: "chat", text: "Set the quantity to two." });
  expect((await a.web.get("/api/cart")).body.total).toBe(600);
});

test("duplicate high-value browser approvals race for a single order", async () => {
  const a = await account();
  const handle = await a.prepare(7);
  await a.run({ kind: "confirm", handle }).expect(200);
  expect((await a.web.get("/api/orders")).body.items).toHaveLength(0);
  const extra = { kind: "extra", handle: (await a.read()).pending.handle };
  const pair = await Promise.all([a.run(extra), a.run(extra)]);
  expect(pair.map((r) => r.status).sort()).toEqual([200, 409]);
  expect((await a.web.get("/api/orders")).body.items).toHaveLength(1);
});

test.each([
  ["under Rs 300", []],
  ["up to Rs 300", [300]],
  ["exactly Rs 300", [300]],
  ["exactly ₹350", [350]],
  ["up to INR 350", [300, 350]],
] as const)(
  "server enforces %s even if provider omits price",
  async (phrase, prices) => {
    const a = await account();
    script.push(["search_restaurants", {}], "Checked.");
    await a.run({ kind: "chat", text: "Find veg food " + phrase }).expect(200);
    const state = await a.read();
    expect(
      state.history
        .at(-1)
        .content.options.map((d: { price: number }) => d.price)
        .sort(),
    ).toEqual(prices);
  },
);
test("exact cart target rejects a cheaper existing cart and survives later turns", async () => {
  const a = await account();
  await a.prepare();
  script.push(["preview_order", {}], "Check total.");
  await a.run({
    kind: "chat",
    text: "I need exactly Rs 350 in total. Review it.",
  });
  expect((await a.read()).pending).toBeUndefined();
  expect((await a.run({ kind: "preview" })).text).toContain("must equal ₹350");
  expect((await a.web.get("/api/orders")).body.items).toHaveLength(0);
});
test("quantity edits retain a strict budget, allergens, diet and ETA across weaker requests", async () => {
  const a = await account();
  script.push(
    ["search_restaurants", {}],
    ["add_to_cart", { dish_id: "D9001" }],
    "Added.",
  );
  await a.run({
    kind: "chat",
    text: "Add vegetarian millet under Rs 601 within 15 minutes, no peanuts.",
  });
  script.push(
    [
      "search_restaurants",
      { budget: 900, max_eta: 60, diet: "nonveg", allergens: [] },
    ],
    ["update_cart_item", { dish_id: "D9001", quantity: 2 }],
    "Checked.",
  );
  await a.run({ kind: "chat", text: "Make it two." });
  expect((await a.read()).rules).toMatchObject({
    diet: "veg",
    budget: 600,
    max_eta: 15,
    allergens: ["peanut"],
  });
  expect((await a.web.get("/api/cart")).body.total).toBe(600);
  script.push(
    ["update_cart_item", { dish_id: "D9001", quantity: 3 }],
    "Checked.",
  );
  await a.run({ kind: "chat", text: "Make it three." });
  expect((await a.web.get("/api/cart")).body.total).toBe(600);
});
test("truncated generated text cannot become a successful turn or approve a preview", async () => {
  const a = await account();
  const handle = await a.prepare();
  script.push({ truncated: "Finished." });
  const response = await a.run({ kind: "chat", text: "Confirm now." });
  expect(response.text).toContain('"state":"failed"');
  expect((await a.read()).history.at(-1).content.text).toContain(
    "stopped early",
  );
  await a.run({ kind: "confirm", handle }).expect(409);
  expect((await a.web.get("/api/orders")).body.items).toHaveLength(0);
});

test("a lost MCP response reconciles the committed cart without replaying a write", async () => {
  const a = await account();
  await a.run({ kind: "browse", query: "millet" });
  const send = globalThis.fetch;
  let writes = 0;
  const intercept = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async (url, init) => {
      const response = await send(url, init);
      if (
        typeof init?.body === "string" &&
        init.body.includes('"add_to_cart"') &&
        init.body.includes("tools/call")
      ) {
        writes++;
        await response.text();
        throw Error("lost response");
      }
      return response;
    });
  try {
    const r = await a.run({ kind: "add", dish_id: "D9001", quantity: 1 });
    expect(writes).toBe(1);
    expect(r.text).toContain('"state":"failed"');
    expect(r.text.lastIndexOf("view_cart")).toBeGreaterThan(
      r.text.lastIndexOf("add_to_cart"),
    );
    expect((await a.web.get("/api/cart")).body.total).toBe(300);
  } finally {
    intercept.mockRestore();
  }
});
test("repeated generation steps cannot add the same dish twice in one turn", async () => {
  const a = await account();
  script.push(
    ["search_restaurants", {}],
    ["add_to_cart", { dish_id: "D9001" }],
    ["add_to_cart", { dish_id: "D9001" }],
    "Check cart.",
  );
  await a.run({ kind: "chat", text: "Add one millet." });
  expect((await a.web.get("/api/cart")).body.total).toBe(300);
});
test("an expired turn deadline clears pending approvals and reports a timeout", async () => {
  const a = await account();
  const handle = await a.prepare();
  const original = AbortSignal.timeout.bind(AbortSignal);
  const timeout = vi
    .spyOn(AbortSignal, "timeout")
    .mockImplementation((ms) =>
      ms === Number(process.env.GENIE_TIMEOUT_MS ?? 60000)
        ? AbortSignal.abort()
        : original(ms),
    );
  try {
    const r = await a.run({ kind: "chat", text: "Review the order" });
    expect(r.text).toContain("Request timed out");
    expect(r.text).toContain('"state":"failed"');
  } finally {
    timeout.mockRestore();
  }
  await a.run({ kind: "confirm", handle }).expect(409);
  expect((await a.web.get("/api/orders")).body.items).toHaveLength(0);
});

test("numeric edit and cart display use MCP without generation", async () => {
  const a = await account();
  await a.prepare();
  await a.run({ kind: "chat", text: "Make it 2." }).expect(200);
  await a.run({ kind: "chat", text: "Show my cart" }).expect(200);
  expect(prompts).toHaveLength(0);
  expect((await a.web.get("/api/cart")).body.total).toBe(600);
  expect((await a.read()).pending).toBeUndefined();
});

test("slow single item generation stops at a verified preview without consent", async () => {
  const a = await account();
  const now = Date.now.bind(Date);
  const clock = vi
    .spyOn(Date, "now")
    .mockImplementation(() => now() + prompts.length * 16000);
  try {
    script.push(
      ["search_restaurants", {}],
      ["add_to_cart", { dish_id: "D9001", quantity: 1 }],
    );
    await a.run({ kind: "chat", text: "Order one millet" }).expect(200);
    expect(prompts).toHaveLength(2);
    expect((await a.read()).pending?.stage).toBe("confirm");
    expect((await a.web.get("/api/orders")).body.items).toHaveLength(0);
  } finally {
    clock.mockRestore();
  }
});

test("explicit allergen exclusions survive omitted tool filters and an attempted unsafe edit", async () => {
  const a = await account();
  script.push(
    ["search_restaurants", {}],
    ["add_to_cart", { dish_id: "D9004" }],
    "Check alternatives.",
  );
  await a
    .run({
      kind: "chat",
      text: "Add a vegetarian lunch without dairy or soy, avoid gluten.",
    })
    .expect(200);
  const state = await a.read();
  expect(state.rules.allergens).toEqual(
    expect.arrayContaining(["dairy", "soy", "gluten"]),
  );
  expect((await a.web.get("/api/cart")).body.total).toBe(0);
  expect(state.pending).toBeUndefined();
});
test("follow-up search cannot weaken a saved spice range", async () => {
  const a = await account();
  script.push(
    ["search_restaurants", { min_spice_level: 3, max_spice_level: 4 }],
    "No matches.",
  );
  await a.run({ kind: "chat", text: "Find spicy dishes." }).expect(200);
  script.push(
    ["search_restaurants", { min_spice_level: 0, max_spice_level: 5 }],
    "Checked.",
  );
  await a.run({ kind: "chat", text: "Check again." }).expect(200);
  expect((await a.read()).rules).toMatchObject({
    min_spice_level: 3,
    max_spice_level: 4,
  });
});

test("delegated discovery ranks a verified shortlist and stops before consent", async () => {
  const a = await account();
  script.push(["search_restaurants", {}]);
  const result = await a.run({
    kind: "chat",
    text: "Please get me a vegetarian meal below ₹410.",
  });
  expect(prompts).toHaveLength(1);
  expect((await a.read()).pending?.preview.total).toBe(300);
  expect(result.text).not.toMatch(/confirmation_id|sealed/);
  expect((await a.web.get("/api/orders")).body.items).toHaveLength(0);
});
test("a search for ordering options cannot grant write access, repeat reads reuse this turn only", async () => {
  const a = await account();
  script.push(
    ["search_restaurants", {}],
    ["search_restaurants", {}],
    ["view_cart", {}],
    ["add_to_cart", { dish_id: "D9001" }],
    "Here are the choices.",
  );
  const response = await a.run({
    kind: "chat",
    text: "Could you show me something I can order?",
  });
  expect(response.text.match(/"type":"start"/g)).toHaveLength(2);
  expect((await a.web.get("/api/cart")).body.total).toBe(0);
});
test("delegation cannot bypass omitted spice and allergen filters or exact totals", async () => {
  const a = await account();
  script.push(
    ["search_restaurants", {}],
    ["add_to_cart", { dish_id: "D9004" }],
    "No eligible choices.",
  );
  await a.run({
    kind: "chat",
    text: "Order something spicy without dairy for exactly ₹350.",
  });
  expect((await a.web.get("/api/cart")).body.total).toBe(0);
  expect((await a.read()).pending).toBeUndefined();
});

test("an incremental edit revokes the old handle and respects the saved total", async () => {
  const a = await account();
  await a.profile({ budget: 610 });
  const handle = await a.prepare();
  await a.run({ kind: "chat", text: "Add another." });
  await a.run({ kind: "confirm", handle }).expect(409);
  expect((await a.web.get("/api/cart")).body.total).toBe(600);
  await a.run({ kind: "chat", text: "Add another one!" });
  expect((await a.web.get("/api/cart")).body.total).toBe(600);
  expect(prompts).toHaveLength(0);
  expect((await a.web.get("/api/orders")).body.items).toHaveLength(0);
});
test("comparative discovery leaves the original cart reviewable and only swaps to a cheaper milder dish", async () => {
  const a = await account();
  await a.run({ kind: "browse", query: "" });
  await a.run({ kind: "add", dish_id: "D9004", quantity: 1 });
  script.push(
    ["search_restaurants", {}],
    ["remove_from_cart", { dish_id: "D9004" }],
    "One option.",
  );
  await a.run({ kind: "chat", text: "Show a cheaper and less spicy dish." });
  expect(
    (await a.read()).history
      .at(-1)
      .content.options.map((o: { dish_id: string }) => o.dish_id),
  ).toEqual(["D9001"]);
  await a.run({ kind: "preview" });
  expect((await a.read()).pending.preview.total).toBe(350);
  script.push(
    ["search_restaurants", {}],
    [
      "replace_cart_item",
      { old_dish_id: "D9004", dish_id: "D9001", quantity: 1 },
    ],
    "Swapped.",
  );
  await a.run({
    kind: "chat",
    text: "Swap the loaf for a cheaper and less spicy option.",
  });
  expect((await a.web.get("/api/cart")).body.total).toBe(300);
  expect((await a.read()).pending).toBeUndefined();
});
test("a named removal cannot target an unrelated single line", async () => {
  const a = await account();
  await a.prepare();
  script.push(["remove_from_cart", { dish_id: "D9001" }], "No such item.");
  await a.run({ kind: "chat", text: "Remove the sandwich." });
  expect((await a.web.get("/api/cart")).body.total).toBe(300);
});
test("a previous purchase does not authorize a newly excluded ingredient", async () => {
  const a = await account();
  await a.run({ kind: "browse", query: "loaf" });
  await a.run({ kind: "add", dish_id: "D9004", quantity: 1 });
  await a.run({ kind: "preview" });
  await a.run({ kind: "confirm", handle: (await a.read()).pending.handle });
  expect((await a.web.get("/api/orders")).body.items).toHaveLength(1);
  const recall = async () => {
    script.push(
      ["recent_orders", {}],
      ["search_restaurants", { dish_name: "loaf" }],
      "Checked the menu.",
    );
    await a.run({ kind: "chat", text: "Can I still get my usual?" });
    expect(prompts.at(-1)).toContain("frequent");
    return (await a.read()).history.at(-1).content.options;
  };
  expect(await recall()).toMatchObject([{ dish_id: "D9004" }]);
  await a.profile({ allergens: ["peanut", "dairy"] });
  expect(await recall()).toEqual([]);
  expect((await a.web.get("/api/cart")).body.total).toBe(0);
});
test("a conditional request or existing cart never triggers delegated selection", async () => {
  for (const existing of [true, false]) {
    const a = await account();
    if (existing) await a.prepare();
    script.push(["search_restaurants", {}], "Found options.");
    await a.run({
      kind: "chat",
      text: existing
        ? "Order a veg meal under 450."
        : "Order a veg meal under 450 only if my friend agrees.",
    });
    expect((await a.web.get("/api/cart")).body.total).toBe(existing ? 300 : 0);
    expect((await a.read()).pending).toBeUndefined();
  }
});
