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
