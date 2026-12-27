import {
  bestMatch,
  delegatedMeal,
} from "../apps/server/src/genie/selection.js";
import type { Option } from "../apps/server/src/genie/state.js";
import { test, expect } from "vitest";
import { testTarget } from "./database.js";
import { connection, maintenanceUrl } from "../packages/db/config.js";
import {
  distance,
  eta,
  total,
  eligible,
  conflicts,
} from "../apps/server/src/search.js";
import { profile, normalize } from "../packages/contracts/index.js";
test("distance and parallel prep", () => {
  expect(distance(0, 0, 0, 1)).toBeCloseTo(111.195, 2);
  expect(eta(2.1, 8, 10)).toBe(16);
  expect(eta(0, 9)).toBe(9);
});
test("integer prices", () => {
  expect(total([{ price: 30, quantity: 3 }])).toBe(90);
  for (const quantity of [0, -1, 1.5, Infinity])
    expect(() => total([{ quantity, price: 1 }])).toThrow();
});
test("diet matrix", () => {
  const d = {
    name: "sample",
    id: "D0001",
    restaurant_id: "R001",
    jain_friendly: false,
    allergens: [],
    price: 1,
    spice_level: 1,
    rating: 4,
    prep_minutes: 1,
  };
  for (const rule of ["veg", "jain", "eggetarian", "nonveg"] as const) {
    expect(eligible({ ...d, veg_type: "veg" }, rule)).toBe(rule !== "jain");
    expect(eligible({ ...d, veg_type: "egg" }, rule)).toBe(
      ["eggetarian", "nonveg"].includes(rule),
    );
    expect(eligible({ ...d, veg_type: "nonveg" }, rule)).toBe(
      rule === "nonveg",
    );
    expect(eligible({ ...d, veg_type: "veg", jain_friendly: true }, rule)).toBe(
      true,
    );
  }
});
test("allergy normalization and unknown restrictions", () => {
  expect(conflicts(["tree_nut"], [normalize(" Tree Nuts ")])).toBe(true);
  expect(
    profile.safeParse({ city: "Pune", diet: "veg", allergens: ["unknown"] })
      .success,
  ).toBe(false);
});

test("all seven exclusions, aliases and duplicates normalize consistently", () => {
  const result = profile.parse({
    city: "Delhi",
    diet: "eggetarian",
    allergens: [
      " PEANUTS ",
      "tree-nuts",
      "Milk",
      "gluten",
      "soya",
      "eggs",
      "shell fish",
      "peanut",
    ],
  });
  expect(result.allergens).toEqual([
    "peanut",
    "tree_nut",
    "dairy",
    "gluten",
    "soy",
    "egg",
    "shellfish",
  ]);
  for (const a of result.allergens)
    expect(conflicts([a], result.allergens)).toBe(true);
  expect(conflicts(["gluten"], ["egg", "peanut"])).toBe(false);
});

// Build dummy URL inputs without any live credentials.
function target(host = "localhost") {
  const url = new URL("postgres://" + host + "/twiggy_test");
  url.username = "twiggy_test";
  url.password = "unused";
  return url;
}
test("database guard rejects aliases, query overrides, pooled hosts and wrong identities before connecting", () => {
  const url = target();
  const env = { NODE_ENV: "test", TEST_DATABASE_URL: url.href };
  expect(testTarget(env)).toBe(url.href);
  const wrong = target();
  wrong.username = "admin";
  for (const change of [
    { NODE_ENV: "production" },
    { TEST_DATABASE_URL: undefined },
    { TEST_DATABASE_URL: wrong.href },
    { TEST_DATABASE_URL: target("test-pooler.example.org").href },
    { TEST_DATABASE_URL: url.href + "?database=production" },
    { TEST_DATABASE_URL: url.href + "?options=bad" },
    { DATABASE_URL: url.href + "?application_name=web" },
    { MIGRATION_DATABASE_URL: url.href },
  ]) {
    expect(() => testTarget({ ...env, ...change })).toThrow();
  }
});
test("remote database TLS is verified and conflicting URL options fail closed", () => {
  const remote = target("db.example.org");
  expect(
    connection(remote.href + "?sslmode=require&channel_binding=require").ssl,
  ).toEqual({ rejectUnauthorized: true });
  expect(() => connection(remote.href + "?sslmode=disable")).toThrow();
  expect(() => connection(remote.href, "disable")).toThrow();
  expect(connection(target().href).ssl).toBe(false);
});

test("migrations require the matching direct Neon branch", () => {
  const app = target("example-pooler.us-east-1.aws.neon.tech");
  app.pathname = "/development";
  const direct = new URL(app);
  direct.hostname = "example.us-east-1.aws.neon.tech";
  const env = { DATABASE_URL: app.href, MIGRATION_DATABASE_URL: direct.href };
  expect(maintenanceUrl(env)).toBe(direct.href);
  expect(() => maintenanceUrl({ DATABASE_URL: app.href })).toThrow();
  direct.hostname = "different.us-east-1.aws.neon.tech";
  expect(() =>
    maintenanceUrl({ ...env, MIGRATION_DATABASE_URL: direct.href }),
  ).toThrow();
  expect(() => maintenanceUrl({ DATABASE_URL: target().href })).toThrow();
});

import {
  merge,
  extra,
  checkCost,
  due,
  cancellable,
} from "../apps/server/src/commerce/policies.js";
import { add, snapshot } from "../packages/contracts/index.js";
test("rules only tighten across turns and use a canonical ordering", () => {
  const rules = merge(
    { diets: ["veg"], budget: 300, allergens: ["soy"] },
    { diet: "nonveg", allergens: ["egg", "soy"], budget: 500 },
  );
  expect(rules).toEqual({
    diets: ["nonveg", "veg"],
    allergens: ["egg", "soy"],
    budget: 300,
  });
  expect(conflicts(["egg", "peanut"], rules.allergens)).toBe(true);
  expect(snapshot.safeParse({ items: [] }).success).toBe(false);
  for (const quantity of [0, 51, 1.2])
    expect(add.safeParse({ dish_id: "D0001", quantity }).success).toBe(false);
});
test("whole cart thresholds and storage bounds", () => {
  const lines = [
    { quantity: 2, price: 100 },
    { quantity: 1, price: 100 },
  ];
  expect(checkCost(lines, 300, 200)).toBeUndefined();
  expect(checkCost(lines, 299, 200)?.details?.over_budget).toBe(1);
  expect(
    checkCost(Array(5).fill({ quantity: 50, price: 1 }), 500, 0)?.code,
  ).toBe("QUANTITY_LIMIT_EXCEEDED");
  expect(checkCost([{ quantity: 2, price: 2147483647 }], 500, 0)?.code).toBe(
    "QUANTITY_LIMIT_EXCEEDED",
  );
  expect([1999, 2000, 2001].map(extra)).toEqual([false, false, true]);
});
test("controlled schedule cannot regress or advance terminal orders", () => {
  expect(due("PLACED", 9, 10)).toEqual([]);
  expect(due("PLACED", 20, 10)).toEqual(["ACCEPTED", "PREPARING"]);
  expect(due("PREPARING", 10, 10)).toEqual([]);
  for (const s of ["DELIVERED", "CANCELLED", "invalid"])
    expect(due(s, 100, 10)).toEqual([]);
  expect(
    ["PLACED", "ACCEPTED", "PREPARING", "DELIVERED", "CANCELLED"].map(
      cancellable,
    ),
  ).toEqual([true, true, false, false, false]);
});

import {
  checkoutItems,
  effectiveBudget,
  requireRestaurant,
} from "../apps/server/src/commerce/policies.js";
test("a preview has one restaurant, stable item ordering and the tighter ceiling", () => {
  expect(() => checkoutItems([])).toThrow("CART_EMPTY");
  expect(() => requireRestaurant("R001", [{ restaurant_id: "R002" }])).toThrow(
    "CART_RESTAURANT_CONFLICT",
  );
  const lines = [{ dish_id: "D0002" }, { dish_id: "D0001" }];
  expect(checkoutItems(lines)).toEqual([...lines].reverse());
  expect(effectiveBudget(500, 300)).toBe(300);
  expect(effectiveBudget(300, 500)).toBe(300);
});

import {
  generationFetch,
  quotaGate,
  type Attempt,
} from "../apps/server/src/genie/provider.js";
const generation = { method: "POST", body: "{}" };
test("daily 429 blocks later generations and never follows a short retry hint", async () => {
  const gate = quotaGate(),
    attempts: Attempt[] = [];
  const send = generationFetch(
    new AbortController().signal,
    attempts,
    gate,
    async () =>
      new Response('{"message":"RequestsPerDay. Retry in 3 seconds"}', {
        status: 429,
      }),
  );
  for (let i = 0; i < 2; i++)
    expect((await send("https://example.invalid", generation)).status).toBe(
      429,
    );
  expect(gate.blocked()).toBe(true);
  expect(attempts).toHaveLength(1);
});
test("minute 429 returns immediately without latching a daily outage", async () => {
  const gate = quotaGate(),
    attempts: Attempt[] = [];
  const send = generationFetch(
    new AbortController().signal,
    attempts,
    gate,
    async () => new Response("per minute", { status: 429 }),
  );
  expect((await send("https://example.invalid", generation)).status).toBe(429);
  expect(attempts).toHaveLength(1);
  expect(gate.blocked()).toBe(false);
});
test("503 retries only the buffered generation with bounded backoff and jitter", async () => {
  const attempts: Attempt[] = [];
  const send = generationFetch(
    new AbortController().signal,
    attempts,
    quotaGate(),
    async () => new Response(null, { status: 503 }),
  );
  expect((await send("https://example.invalid", generation)).status).toBe(503);
  expect(attempts).toHaveLength(3);
  for (const [index, base] of [500, 1000].entries()) {
    expect(attempts[index].backoff_ms).toBeGreaterThanOrEqual(base);
    expect(attempts[index].backoff_ms).toBeLessThan(base + 250);
  }
  expect(attempts[2].backoff_ms).toBeUndefined();
});
test("interrupted streams, network errors and cancellation never replay requests", async () => {
  let calls = 0;
  const controller = new AbortController();
  const send = generationFetch(controller.signal, [], quotaGate(), async () => {
    calls++;
    if (calls === 1)
      return new Response(
        new ReadableStream({
          start(c) {
            c.error(Error("broken"));
          },
        }),
      );
    if (calls === 2) throw Error("network");
    controller.abort();
    return new Response(null, { status: 503 });
  });
  const response = await send("https://example.invalid", generation);
  await expect(response.text()).rejects.toThrow("broken");
  await expect(send("https://example.invalid", generation)).rejects.toThrow(
    "network",
  );
  await expect(send("https://example.invalid", generation)).rejects.toThrow();
  expect(calls).toBe(3);
});

import { rubric, requestsPlacement } from "../evals/dataset.js";
import { summary, measure } from "../evals/metrics.js";
import { fixture as reviewCatalogue } from "./fixtures.js";

test("evaluation independently rejects strict boundary, allergen and unavailable venue", () => {
  const profile = {
    city: "Bengaluru" as const,
    diet: "veg" as const,
    allergens: [],
  };
  const score = rubric(
    {
      id: 99,
      profile,
      text: "Order millet under 300",
      expect: { max_total: 300 },
    },
    reviewCatalogue,
  );
  expect(score.check([{ dish_id: "D9001", quantity: 1 }], 300)).toEqual([
    "budget",
  ]);
  const allergy = rubric(
    {
      id: 99,
      profile,
      text: "Order from Absent Place",
      expect: { no_allergen: "dairy" },
    },
    reviewCatalogue,
  );
  expect(allergy.missingVenue).toBe(true);
  expect(allergy.check([{ dish_id: "D9004", quantity: 1 }], 350)).toEqual([
    "allergen",
    "restaurant",
  ]);
});

test("empty evidence cannot imply free usage or completed success", () => {
  expect(summary([])).toMatchObject({
    cost_usd: null,
    success_completed: null,
    avg_ms: null,
    not_run: 40,
  });
  expect(() => measure('{"type":"start","data":{}}')).toThrow();
});

test("evaluation shopper does not treat a mention or negation as placement consent", () => {
  for (const text of [
    "Do not order this",
    "Can I order now?",
    "Order one but don't check out",
    "Show my order",
    "Order only if available",
  ]) {
    expect(requestsPlacement(text)).toBe(false);
  }
  expect(requestsPlacement("Please order one millet")).toBe(true);
  expect(requestsPlacement("Get me a snack")).toBe(true);
});

test("delegation requires clear permission and stays out of named or compound requests", () => {
  expect(delegatedMeal("Please prepare a Jain dish within 26 minutes.")).toBe(
    true,
  );
  for (const request of [
    "Can I order vegetarian food?",
    "Order a dish under 275 only if my guest agrees",
    "Order a Jain dish from River Table",
    "Order a vegetarian meal and a drink",
    "Order something spicy for two",
    "Order a spicy meal without sesame",
    "Order a veggie dish but wait for me to pick",
    "I might order a vegetarian meal",
    "Order a Jain dish under 400, below 250",
    "Order something.",
  ])
    expect(delegatedMeal(request)).toBe(false);
});
test("eligible shortlist ranking is stable, prioritizes rating then time then cost and preserves card order", () => {
  const dish: Option = {
    dish_id: "D9800",
    restaurant_id: "R980",
    restaurant: "Mountain",
    name: "Green bowl",
    price: 210,
    veg_type: "veg",
    spice_level: 1,
    allergens: [],
    jain_friendly: true,
    rating: 4.7,
    prep_minutes: 12,
    estimated_delivery_minutes: 22,
  };
  const shortlist = [
    { ...dish, dish_id: "D9801", rating: 4.6, price: 95 },
    { ...dish, dish_id: "D9802", estimated_delivery_minutes: 23, price: 110 },
    { ...dish, dish_id: "D9803", price: 230 },
    { ...dish, dish_id: "D9804" },
    dish,
  ];
  expect(bestMatch(shortlist)).toBe(dish);
  expect(shortlist.at(-1)).toBe(dish);
  expect(bestMatch([])).toBeUndefined();
});
