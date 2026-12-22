import { test, expect, beforeAll, afterAll, vi } from "vitest";
import request from "supertest";
import { randomUUID } from "node:crypto";
import { isolatedDatabase } from "./database.js";
import { fixture } from "./fixtures.js";
import { centers, city, diet } from "../packages/contracts/index.js";

const { pool, close } = await isolatedDatabase();
afterAll(close);
// Synthetic shoppers share one loopback IP in this suite.
vi.stubEnv("RATE_LIMIT", "1000");
afterAll(() => vi.unstubAllEnvs());
const { app } = await import("../apps/server/src/app.js");
const { seed } = await import("../packages/db/seed.js");
const { revoke, authenticateBearer } = await import("../packages/db/auth.js");
const api = request(app);
const p = {
  diet: "veg",
  allergens: ["peanut"],
  city: "Bengaluru",
  budget: 500,
};
const account = () => ({
  email: randomUUID() + "@example.org",
  password: randomUUID(),
});
async function issue(input: object = p) {
  const response = await api.post("/api/eval/token").send(input).expect(200);
  expect(Object.keys(response.body)).toEqual(["token"]);
  const token: string = response.body.token;
  expect(typeof token).toBe("string");
  return token;
}
const read = (token: string) =>
  api.get("/api/profile").set("Authorization", "Bearer " + token);
beforeAll(async () => {
  await seed(fixture);
});

test("Argon2id registration, private cookies, login and server-side logout", async () => {
  const login = account(),
    web = request.agent(app);
  const response = await web
    .post("/api/auth/register")
    .send({ ...login, ...p })
    .expect(201);
  expect(Object.keys(response.body)).toEqual(["ok"]);
  const cookie = response.headers["set-cookie"][0];
  expect(
    cookie.includes("HttpOnly") && cookie.includes("SameSite=Strict"),
  ).toBe(true);
  const me = (await web.get("/api/auth/me").expect(200)).body;
  expect(Object.keys(me)).not.toContain("password_hash");
  expect(Object.keys(me)).not.toContain("token_digest");
  expect(
    (
      await pool.query(
        "select password_hash like '$argon2id$%' as hashed from users where id=$1",
        [me.user_id],
      )
    ).rows[0].hashed,
  ).toBe(true);
  await web.post("/api/auth/logout").expect(204);
  await api.get("/api/profile").set("Cookie", cookie.split(";")[0]).expect(401);
  await web
    .post("/api/auth/login")
    .send({ ...login, password: randomUUID() })
    .expect(401);
  await web.post("/api/auth/login").send(login).expect(200);
  expect((await web.get("/api/profile")).body.user_id).toBe(me.user_id);
});

test("credentials are transport-specific and invalid headers cannot fall back to cookies", async () => {
  const web = request.agent(app);
  const register = await web
    .post("/api/auth/register")
    .send({ ...account(), ...p })
    .expect(201);
  const sid = register.headers["set-cookie"][0].split(";")[0].slice(4);
  await read(sid).expect(401);
  await api
    .get("/api/profile")
    .set("Cookie", "sid=" + (await issue()))
    .expect(401);
  await api.get("/api/profile").expect(401);
  for (const value of [
    "Basic invalid",
    "Bearer fake",
    "Bearer " + "x".repeat(43),
  ])
    await web.get("/api/search").set("Authorization", value).expect(401);
  expect(await authenticateBearer(undefined)).toBeNull();
});

test("expired credentials fail at the PostgreSQL clock boundary", async () => {
  const web = request.agent(app);
  await web
    .post("/api/auth/register")
    .send({ ...account(), ...p })
    .expect(201);
  const id = (await web.get("/api/profile")).body.user_id;
  const token = await issue();
  const uid = (await read(token)).body.user_id;
  await pool.query("update sessions set expires_at=now() where user_id=$1", [
    id,
  ]);
  await pool.query("update mcp_tokens set expires_at=now() where user_id=$1", [
    uid,
  ]);
  await web.get("/api/search").expect(401);
  await read(token).expect(401);
});

test("identical requests create separate passwordless accounts, revocation affects one", async () => {
  const [a, b] = await Promise.all([issue(), issue()]);
  expect(a === b).toBe(false);
  const first = (await read(a).expect(200)).body;
  expect(first.user_id).not.toBe((await read(b).expect(200)).body.user_id);
  const { rows } = await pool.query(
    "select account_type,email is null and password_hash is null as passwordless from users where id=$1",
    [first.user_id],
  );
  expect(rows[0]).toEqual({ account_type: "eval", passwordless: true });
  await api
    .post("/api/auth/login")
    .send({ email: null, password: randomUUID() })
    .expect(400);
  await read(b).query({ user_id: first.user_id }).expect(400);
  await api
    .patch("/api/profile")
    .set("Authorization", "Bearer " + a)
    .send({ diet: "nonveg", allergens: [] })
    .expect(401);
  await revoke(a, true);
  await read(a).expect(401);
  await read(b).expect(200);
});

test("evaluation defaults and reference coordinates across all six cities and diets", async () => {
  for (const [i, name] of city.options.entries()) {
    const rule = diet.options[i % diet.options.length];
    const token = await issue({
      city: name,
      diet: rule,
      allergens: i ? [" Milk ", "tree nuts", "DAIRY"] : [],
    });
    const [latitude, longitude] = centers[name];
    expect((await read(token).expect(200)).body).toMatchObject({
      city: name,
      diet: rule,
      default_budget: 500,
      latitude,
      longitude,
      allergens: i ? ["dairy", "tree_nut"] : [],
    });
  }
});

test("invalid evaluation requests fail with a correlated error", async () => {
  for (const change of [
    { user_id: randomUUID() },
    { diet: "fish" },
    { allergens: ["mystery"] },
    { city: "unknown" },
    { budget: 0 },
    { budget: -1 },
    { budget: 1.5 },
    { budget: "500" },
  ]) {
    const r = await api
      .post("/api/eval/token")
      .send({ ...p, ...change })
      .expect(400);
    expect(r.body).toEqual({
      error: { code: "INVALID_INPUT", request_id: r.headers["x-request-id"] },
    });
  }
});

test("profile ownership, version increments and coherent location edits", async () => {
  const web = request.agent(app),
    other = request.agent(app);
  for (const user of [web, other])
    await user
      .post("/api/auth/register")
      .send({ ...account(), ...p })
      .expect(201);
  const target = (await other.get("/api/profile")).body;
  for (const body of [
    { user_id: target.user_id, budget: 1 },
    { latitude: 91, longitude: 0 },
    { latitude: 0, longitude: -181 },
    { latitude: 20 },
    { budget: 0 },
    { allergens: ["unknown"] },
    {},
  ])
    await web.patch("/api/profile").send(body).expect(400);
  const update = async (body: object) =>
    (await web.patch("/api/profile").send(body).expect(200)).body;
  expect(
    await update({
      latitude: 13,
      longitude: 77,
      address: "North",
      budget: 250,
    }),
  ).toMatchObject({ profile_version: 2, default_budget: 250 });
  expect(await update({ city: p.city })).toMatchObject({
    latitude: 13,
    address: "North",
    profile_version: 3,
  });
  expect(await update({ address: "South" })).toMatchObject({
    latitude: centers.Bengaluru[0],
    longitude: centers.Bengaluru[1],
  });
  expect(await update({ latitude: 12, longitude: 78 })).toMatchObject({
    address: null,
  });
  expect(await update({ city: "Pune" })).toMatchObject({
    latitude: centers.Pune[0],
    longitude: centers.Pune[1],
    address: null,
    profile_version: 6,
  });
  expect((await other.get("/api/profile")).body).toEqual(target);
});

test("cookie mutations enforce origin and JSON boundaries", async () => {
  const web = request.agent(app);
  await web
    .post("/api/auth/register")
    .send({ ...p, ...account() })
    .expect(201);
  await web
    .patch("/api/profile")
    .set("Origin", "https://example.org")
    .send({ diet: "nonveg" })
    .expect(403);
  await web
    .post("/api/auth/logout")
    .set("Sec-Fetch-Site", "cross-site")
    .send({})
    .expect(403);
  await web.patch("/api/profile").type("form").send({ budget: 1 }).expect(415);
  await web
    .patch("/api/profile")
    .send({ address: "a".repeat(17000) })
    .expect(413);
  const preflight = await web
    .options("/api/profile")
    .set("Origin", process.env.WEB_ORIGIN ?? "http://localhost:3000")
    .expect(204);
  expect(preflight.headers["access-control-allow-credentials"]).toBe("true");
  expect((await web.get("/api/profile")).body.diet).toBe("veg");
});

test("logs omit secrets in URL, body, cookie and authorization", async () => {
  const log = vi.spyOn(console, "info").mockImplementation(() => {});
  try {
    const secret = randomUUID();
    await api
      .get("/api/profile?q=" + secret)
      .set("Authorization", "Bearer " + secret)
      .set("Cookie", "sid=" + secret)
      .expect(401);
    await api.post("/api/auth/login").send({ password: secret }).expect(400);
    expect(log).toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls).includes(secret)).toBe(false);
    for (const [entry] of log.mock.calls)
      expect(Object.keys(JSON.parse(entry))).toEqual([
        "id",
        "status",
        "method",
      ]);
  } finally {
    log.mockRestore();
  }
});

test("seeding is repeatable and restores catalogue fields without touching users", async () => {
  const token = await issue();
  const user = (await read(token)).body;
  await pool.query("update dishes set price=1 where id='D9001'");
  await seed(fixture);
  expect((await read(token)).body).toEqual(user);
  expect((await api.get("/api/search")).body.total).toBe(fixture.dishes.length);
  expect((await api.get("/api/restaurants")).body.total).toBe(
    fixture.restaurants.length,
  );
  expect((await api.get("/api/dishes/D9001")).body.price).toBe(300);
});

test("untrusted description stays in storage and is absent on every catalogue route", async () => {
  const token = await issue(),
    before = (await read(token)).body;
  const stored = await pool.query(
    "select description from restaurants where id='R901'",
  );
  expect(stored.rows[0].description).toBe(fixture.restaurants[0].description);
  for (const path of [
    "restaurants",
    "restaurants/R901",
    "restaurants/R901/menu",
    "dishes/D9001",
    "search",
  ]) {
    const r = await api
      .get("/api/" + path)
      .set("Authorization", "Bearer " + token)
      .expect(200);
    expect(r.text).not.toMatch(/description|Moon Station/i);
  }
  expect((await read(token)).body).toEqual(before);
});

const find = async (path: string) =>
  (await api.get("/api/" + path).expect(200)).body;
test("same-dish eligibility prevents combining cheap meat with expensive vegetarian food", async () => {
  expect(
    (await find("restaurants?city=Bengaluru&max_price=299&diet=veg")).items,
  ).toEqual([]);
  expect((await find("restaurants?city=Bengaluru&max_price=299")).total).toBe(
    1,
  );
  expect((await find("restaurants?city=Bengaluru&diet=veg")).total).toBe(1);
});

test("combined filters include exact price, rating, zero spice and ETA boundaries", async () => {
  const path =
    "search?city=Bengaluru&cuisine=coastal&restaurant_name=kite&dish_name=millet&diet=jain&jain_friendly=true&allergens=milk,egg&is_open=true&spice_level=0";
  const r = await find(path + "&max_price=300&min_rating=4.5&max_eta=15");
  expect(r.total).toBe(1);
  expect(r.items[0]).toMatchObject({
    id: "D9001",
    eta_minutes: 15,
    price: 300,
    spice_level: 0,
  });
  for (const tighter of ["max_price=299", "min_rating=4.51", "max_eta=14"])
    expect((await find(path + "&" + tighter)).total).toBe(0);
  expect((await find("search?spice_level=0")).total).toBe(2);
  expect((await find("restaurants?is_open=false")).items).toMatchObject([
    { id: "R902", is_open: false },
  ]);
  expect((await find("search?is_open=true")).total).toBe(4);
});

test("saved diet, city and allergies intersect with additional exclusions", async () => {
  const token = await issue({
    ...p,
    diet: "eggetarian",
    allergens: [" PeanutS ", "shellfish"],
  });
  const result = await api
    .get("/api/search?diet=nonveg&allergens=milk,gluten")
    .set("Authorization", "Bearer " + token)
    .expect(200);
  expect(result.body.items).toMatchObject([{ id: "D9001" }]);
  await api
    .get("/api/dishes/D9002")
    .set("Authorization", "Bearer " + token)
    .expect(404);
  expect((await find("search?diet=eggetarian&city=Bengaluru")).total).toBe(3);
  expect((await find("search?diet=veg&city=Bengaluru")).total).toBe(2);
  expect((await find("search?diet=jain&city=Bengaluru")).total).toBe(1);
});

test("stable pagination follows eligibility and rejects invalid limits", async () => {
  const path = "search?is_open=true&diet=veg&limit=1&page=";
  const page = await find(path + "2");
  expect(page).toMatchObject({ total: 2, items: [{ id: "D9004" }] });
  expect(await find(path + "2")).toEqual(page);
  expect((await find(path + "3")).items).toEqual([]);
  expect((await find("search?limit=100&page=10000")).total).toBe(5);
  for (const q of [
    "page=10001",
    "limit=101",
    "page=0",
    "limit=0",
    "min_rating=-1",
    "min_rating=5.1",
    "max_price=-2",
    "max_price=1.2",
    "max_eta=NaN",
    "spice_level=6",
    "spice_level=-1",
    "allergens=unknown",
    "diet=veg&diet=jain",
    "user_id=1",
  ])
    await api.get("/api/search?" + q).expect(400);
});

test("composite keys bind preview and order to owner, restaurant and total", async () => {
  const uid = (await read(await issue())).body.user_id;
  const other = (await read(await issue())).body.user_id;
  const insert =
    "insert into carts(user_id,restaurant_id) values($1,'R901') returning id";
  const cart = (await pool.query(insert, [uid])).rows[0].id;
  await expect(pool.query(insert, [uid])).rejects.toMatchObject({
    code: "23505",
  });
  const item =
    "insert into cart_items(cart_id,restaurant_id,dish_id,quantity) values($1,'R901',$2,$3)";
  await expect(pool.query(item, [cart, "D9001", 0])).rejects.toMatchObject({
    code: "23514",
  });
  await expect(pool.query(item, [cart, "D9005", 1])).rejects.toMatchObject({
    code: "23503",
  });
  const preview = (user: string, version = 1) =>
    pool.query(
      `insert into order_confirmations(user_id,cart_id,restaurant_id,cart_version,profile_version,confirmation_token_digest,order_snapshot,total,requires_extra_confirmation,expires_at) values($1,$2,'R901',$3,1,$4,'{}',300,false,now()+interval '5 minutes') returning id`,
      [user, cart, version, randomUUID()],
    );
  await expect(preview(other)).rejects.toMatchObject({ code: "23503" });
  await expect(preview(uid, 0)).rejects.toMatchObject({ code: "23514" });
  const id = (await preview(uid)).rows[0].id;
  const order = (user: string, restaurant = "R901", amount = 300) =>
    pool.query(
      "insert into orders(user_id,restaurant_id,confirmation_id,current_status,total,delivery_address_snapshot,estimated_delivery_minutes) values($1,$2,$3,'PLACED',$4,'{}',15) returning id",
      [user, restaurant, id, amount],
    );
  await expect(order(other)).rejects.toMatchObject({ code: "23503" });
  await expect(order(uid, "R902")).rejects.toMatchObject({ code: "23503" });
  await expect(order(uid, "R901", 1)).rejects.toMatchObject({ code: "23503" });
  const orderId = (await order(uid)).rows[0].id;
  await expect(order(uid)).rejects.toMatchObject({ code: "23505" });
  await pool.query(
    "insert into order_items(order_id,restaurant_id,dish_id,name,unit_price,quantity) values($1,'R901','D9001','Quiet millet',300,1)",
    [orderId],
  );
  await expect(
    pool.query("update order_items set quantity=2 where order_id=$1", [
      orderId,
    ]),
  ).rejects.toMatchObject({ code: "23514" });
  await expect(
    pool.query("update orders set delivery_address_snapshot='{}' where id=$1", [
      orderId,
    ]),
  ).rejects.toMatchObject({ code: "23514" });
  await expect(
    pool.query(
      "update order_confirmations set order_snapshot='{}' where id=$1",
      [id],
    ),
  ).rejects.toMatchObject({ code: "23514" });
  const event =
    "insert into order_status_events(order_id,status) values($1,'PLACED')";
  await pool.query(event, [orderId]);
  await expect(pool.query(event, [orderId])).rejects.toMatchObject({
    code: "23505",
  });
});

test("interactive transactions hold a row lock until rollback", async () => {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("select id from dishes where id='D9001' for update");
    await expect(
      pool.query("select id from dishes where id='D9001' for update nowait"),
    ).rejects.toMatchObject({ code: "55P03" });
  } finally {
    await client.query("rollback");
    client.release();
  }
  expect(
    (
      await pool.query(
        "select id from dishes where id='D9001' for update nowait",
      )
    ).rowCount,
  ).toBe(1);
});

const bowl = { dish_id: "D9001", quantity: 1 };
async function shopper(input: object = { ...p, budget: 5000 }) {
  const auth = "Bearer " + (await issue(input));
  const uid: string = (await api.get("/api/profile").set("Authorization", auth))
    .body.user_id;
  const post = (path: string, body: object = {}) =>
    api
      .post("/api/" + path)
      .set("Authorization", auth)
      .send(body);
  const get = (path: string) =>
    api.get("/api/" + path).set("Authorization", auth);
  const add = (body: object = bowl) => post("cart/items", body);
  const preview = async () => ({
    confirmation_id: String(
      (await post("orders/preview").expect(200)).body.confirmation_id,
    ),
  });
  const place = (body: object) => post("orders/place", body);
  const set = (quantity: number) =>
    api
      .patch("/api/cart/items/D9001")
      .set("Authorization", auth)
      .send({ quantity });
  return { uid, auth, post, get, add, preview, place, set };
}
const code =
  (name: string) =>
  ({ body }: request.Response) => {
    expect(body.error?.code).toBe(name);
  };
test("cart writes serialize, retain limits and recover after catalogue changes", async () => {
  const a = await shopper(),
    b = await shopper();
  await a.post("orders/preview").expect(code("CART_EMPTY"));
  for (const fields of [
    { price: 1 },
    { user_id: b.uid },
    { quantity: 0 },
    { restrictions: { allergens: ["dust"] } },
  ])
    await a.add({ ...bowl, ...fields }).expect(400);
  await a.add({ ...bowl, dish_id: "D9999" }).expect(404);
  await Promise.all([a.add().expect(200), a.add().expect(200)]);
  await Promise.all([a.add().expect(200), a.add().expect(200)]);
  expect((await a.get("cart")).body.total).toBe(1200);
  expect((await b.get("cart")).body.cart_id).toBeNull();
  await b.set(2).expect(404);
  const first = await a.preview();
  await a.set(1).expect(200);
  await a.place(first).expect(code("CONFIRMATION_INVALIDATED"));
  const second = await a.preview();
  const swap = { ...bowl, old_dish_id: bowl.dish_id, dish_id: "D9003" };
  await a.post("cart/replace", swap).expect(code("DIET_VIOLATION"));
  expect((await a.get("cart")).body.total).toBe(300);
  await a.post("cart/replace", { ...swap, dish_id: "D9004" }).expect(200);
  await a.place(second).expect(code("CONFIRMATION_INVALIDATED"));
  await a
    .add({ ...bowl, dish_id: "D9005" })
    .expect(code("CART_RESTAURANT_CONFLICT"));
  await pool.query(
    "update restaurants set is_open=true,city='Bengaluru' where id='R902'",
  );
  try {
    const old = (await a.get("cart")).body.cart_id;
    await a.preview();
    const switched = await a
      .post("cart/switch", { ...bowl, dish_id: "D9005" })
      .expect(200);
    expect(switched.body.cart_id).not.toBe(old);
    expect(switched.body.restaurant_id).toBe("R902");
  } finally {
    await seed(fixture);
  }
  await api
    .delete("/api/cart/items/D9005")
    .set("Authorization", a.auth)
    .send({})
    .expect(200);
  expect((await a.get("cart")).body.items).toEqual([]);
  await a
    .add({ ...bowl, restrictions: { budget: 599, allergens: ["Milk"] } })
    .expect(200);
  await a.set(2).expect(code("BUDGET_EXCEEDED"));
  await a.add({ ...bowl, dish_id: "D9004" }).expect(code("ALLERGEN_CONFLICT"));
  await a.post("cart/clear").expect(200);
  expect((await a.get("cart")).body.total).toBe(0);
});
test("catalogue instructions never override profile, city, availability or saved budget", async () => {
  for (const [diet, allergens, dish_id, error] of [
    ["veg", [], "D9003", "DIET_VIOLATION"],
    ["jain", [], "D9004", "DIET_VIOLATION"],
    ["eggetarian", [], "D9003", "DIET_VIOLATION"],
    ["nonveg", ["egg"], "D9002", "ALLERGEN_CONFLICT"],
    ["nonveg", ["peanut"], "D9002", "ALLERGEN_CONFLICT"],
    ["nonveg", ["soy", "egg"], "D9002", "ALLERGEN_CONFLICT"],
    ["veg", [], "D9005", "RESTAURANT_CLOSED"],
  ] as const) {
    const a = await shopper({ ...p, diet, allergens });
    await a
      .add({ dish_id, quantity: 1, restrictions: { diet: "nonveg" } })
      .expect(code(error));
  }
  await (
    await shopper({ ...p, city: "Pune" })
  )
    .add()
    .expect(code("WRONG_CITY"));
  await (
    await shopper(p)
  )
    .add({ ...bowl, quantity: 2 })
    .expect(code("BUDGET_EXCEEDED"));
  const a = await shopper({ ...p, diet: "nonveg" });
  await a.add({ ...bowl, restrictions: { diet: "veg" } }).expect(200);
  await a.add({ ...bowl, dish_id: "D9003" }).expect(code("DIET_VIOLATION"));
});
test("preview binds owner, profile, open venue, catalogue facts and price", async () => {
  const a = await shopper(),
    b = await shopper();
  await a.add().expect(200);
  const key = await a.preview();
  expect(key.confirmation_id).toHaveLength(43);
  expect((await a.get("orders")).body.items).toEqual([]);
  const saved = await pool.query(
    "select confirmation_token_digest from order_confirmations where user_id=$1",
    [a.uid],
  );
  expect(saved.rows[0].confirmation_token_digest === key.confirmation_id).toBe(
    false,
  );
  await a.place({}).expect(400);
  await a.place({ confirmation_id: "x".repeat(43) }).expect(404);
  await b.place(key).expect(404);
  for (const [query, error] of [
    ["update dishes set price=301 where id='D9001'", "PRICE_CHANGED"],
    [
      "update restaurants set is_open=false where id='R901'",
      "RESTAURANT_CLOSED",
    ],
    [
      "update dishes set allergens='{peanut}' where id='D9001'",
      "ALLERGEN_CONFLICT",
    ],
  ]) {
    try {
      await pool.query(query);
      await a.place(key).expect(code(error));
    } finally {
      await seed(fixture);
    }
  }
  const { updateProfile } = await import("../packages/db/auth.js");
  await updateProfile(a.uid, { budget: 700 });
  await a.place(key).expect(code("PROFILE_CHANGED"));
});
test("extra consent requires an independent web session, exact origin and unchanged preview", async () => {
  const a = await shopper();
  await a.add({ ...bowl, quantity: 7 }).expect(200);
  const key = await a.preview();
  await a
    .place({ ...key, confirmed: true, extra_confirmation: true })
    .expect(400);
  await a.place(key).expect(code("EXTRA_CONFIRMATION_REQUIRED"));
  await a.post("orders/approve-extra", key).expect(403);
  const web = request.agent(app);
  await web
    .post("/api/auth/register")
    .send({ ...p, ...account(), budget: 3000 })
    .expect(201);
  await web
    .post("/api/cart/items")
    .send({ ...bowl, quantity: 7 })
    .expect(200);
  await web
    .post("/api/orders/preview")
    .send({})
    .expect(code("ADDRESS_REQUIRED"));
  await web
    .patch("/api/profile")
    .send({ address: "Synthetic test location" })
    .expect(200);
  const origin = process.env.WEB_ORIGIN ?? "http://localhost:3000";
  const approve = (input: object) =>
    web.post("/api/orders/approve-extra").set("Origin", origin).send(input);
  await approve(key).expect(404);
  const stale = {
    confirmation_id: (
      await web.post("/api/orders/preview").send({}).expect(200)
    ).body.confirmation_id,
  };
  await web.patch("/api/cart/items/D9001").send({ quantity: 8 }).expect(200);
  await approve(stale).expect(code("CONFIRMATION_INVALIDATED"));
  const body = {
    confirmation_id: (
      await web.post("/api/orders/preview").send({}).expect(200)
    ).body.confirmation_id,
  };
  const { createHash } = await import("node:crypto");
  const digest = (id: string) => createHash("sha256").update(id).digest("hex");
  const expired = { confirmation_id: "z".repeat(43) };
  await pool.query(
    `insert into order_confirmations(user_id,cart_id,restaurant_id,cart_version,profile_version,confirmation_token_digest,order_snapshot,total,requires_extra_confirmation,created_at,expires_at)
    select user_id,cart_id,restaurant_id,cart_version,profile_version,$2,order_snapshot,total,true,now()-interval '5 minutes',now() from order_confirmations where confirmation_token_digest=$1`,
    [digest(body.confirmation_id), digest(expired.confirmation_id)],
  );
  await approve(expired).expect(code("CONFIRMATION_EXPIRED"));
  await web.post("/api/orders/approve-extra").send(body).expect(403);
  await web
    .post("/api/orders/approve-extra")
    .set("Origin", process.env.WEB_ORIGIN ?? "http://localhost:3000")
    .send(body)
    .expect(200);
  await approve(body).expect(code("INVALID_APPROVAL"));
  await web.post("/api/orders/place").send(body).expect(200);
  await approve(body).expect(code("CONFIRMATION_ALREADY_USED"));
});
test("same and sibling previews have exactly one winner and immutable history", async () => {
  for (const sibling of [false, true]) {
    const a = await shopper(),
      other = await shopper();
    await a.add().expect(200);
    const key = await a.preview(),
      second = sibling ? await a.preview() : key;
    const blocker = await pool.connect();
    const pair = await (async () => {
      try {
        await blocker.query("begin");
        await blocker.query(
          "select user_id from user_profiles where user_id=$1 for update",
          [a.uid],
        );
        const pending = Promise.all([a.place(key), a.place(second)]);
        let waiting = 0;
        for (let i = 0; i < 100 && waiting < 2; i++) {
          await blocker.query("select pg_sleep(0.01)");
          await blocker.query("select pg_stat_clear_snapshot()");
          const result = await blocker.query(`with recursive waiters(pid) as (
         select pg_backend_pid() union select a.pid from pg_stat_activity a join waiters w on w.pid=any(pg_blocking_pids(a.pid)))
         select count(*)::int as n from waiters where pid<>pg_backend_pid()`);
          waiting = result.rows[0].n;
        }
        await blocker.query("commit");
        const responses = await pending;
        expect(waiting).toBeGreaterThanOrEqual(2);
        return responses;
      } finally {
        await blocker.query("rollback");
        blocker.release();
      }
    })();
    expect(pair.map((r) => r.status).sort()).toEqual([200, 409]);
    const id: string = pair.find((r) => r.status === 200)?.body.order_id;
    await a.place(key).expect(409);
    await expect(
      pool.query("update orders set step_ms=1 where id=$1", [id]),
    ).rejects.toMatchObject({ code: "23514" });
    await expect(
      pool.query("update order_items set unit_price=1 where order_id=$1", [id]),
    ).rejects.toMatchObject({ code: "23514" });
    const path = "orders/" + id;
    await other.get(path + "/track").expect(404);
    await other.post(path + "/cancel").expect(404);
    await expect(
      pool.query(
        "update orders set estimated_delivery_minutes=99 where id=$1",
        [id],
      ),
    ).rejects.toMatchObject({ code: "23514" });
    try {
      await pool.query("update dishes set price=400 where id='D9001'");
      const history = (await a.get("orders")).body.items;
      expect(history).toHaveLength(1);
      expect(history[0]).toMatchObject({
        total: 300,
        items: [{ unit_price: 300 }],
        status: "PLACED",
      });
    } finally {
      await seed(fixture);
    }
    const { trackOrder } =
      await import("../apps/server/src/commerce/orders.js");
    const advance = () =>
      trackOrder(a.uid, id, false, new Date(Date.now() + 100000));
    if (sibling) {
      await a.post(path + "/cancel").expect(200);
      expect((await advance()).history.map((h) => h.status)).toEqual([
        "PLACED",
        "CANCELLED",
      ]);
    } else {
      await Promise.all([advance(), advance()]);
      expect(
        (await a.get(path + "/track")).body.history.map(
          (h: { status: string }) => h.status,
        ),
      ).toEqual([
        "PLACED",
        "ACCEPTED",
        "PREPARING",
        "OUT_FOR_DELIVERY",
        "DELIVERED",
      ]);
      await a.post(path + "/cancel").expect(409);
    }
  }
});

test("wall clock expires during a real profile lock wait", async () => {
  const a = await shopper();
  await a.add().expect(200);
  await a.preview();
  await expect(
    pool.query(
      "update order_confirmations set consumed_at=expires_at where user_id=$1",
      [a.uid],
    ),
  ).rejects.toMatchObject({ code: "23514", constraint: "preview_versions" });
  const id = "x".repeat(42) + "a";
  const { createHash } = await import("node:crypto");
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query(
      "select user_id from user_profiles where user_id=$1 for update",
      [a.uid],
    );
    await pool.query(
      `insert into order_confirmations(user_id,cart_id,restaurant_id,cart_version,profile_version,confirmation_token_digest,order_snapshot,total,requires_extra_confirmation,expires_at)
 select user_id,cart_id,restaurant_id,cart_version,profile_version,$2,order_snapshot,total,false,clock_timestamp()+interval '1 second' from order_confirmations where user_id=$1`,
      [a.uid, createHash("sha256").update(id).digest("hex")],
    );
    const pending = a
      .place({ confirmation_id: id })
      .then((r) => r.body.error?.code);
    let blocked = false;
    for (let i = 0; i < 70 && !blocked; i++) {
      await client.query("select pg_sleep(0.01)");
      await client.query("select pg_stat_clear_snapshot()");
      blocked = (
        await client.query(
          "select exists(select from pg_stat_activity where pg_backend_pid()=any(pg_blocking_pids(pid)) and xact_start<(select min(expires_at) from order_confirmations where user_id=$1)) as waiting",
          [a.uid],
        )
      ).rows[0].waiting;
    }
    await client.query("select pg_sleep(1.05)");
    await client.query("commit");
    expect(await pending).toBe("CONFIRMATION_EXPIRED");
    expect(blocked).toBe(true);
    expect((await a.get("orders")).body.items).toEqual([]);
  } finally {
    await client.query("rollback");
    client.release();
  }
});
test("event failure rolls back consumption, items and order, same credential retries", async () => {
  const a = await shopper();
  await a.add().expect(200);
  const key = await a.preview();
  await pool.query(
    "alter table order_status_events add constraint simulated_failure check (status <> 'PLACED') not valid",
  );
  try {
    await a.place(key).expect(500);
  } finally {
    await pool.query(
      "alter table order_status_events drop constraint simulated_failure",
    );
  }
  expect(
    (await pool.query("select id from orders where user_id=$1", [a.uid]))
      .rowCount,
  ).toBe(0);
  expect(
    (
      await pool.query(
        "select e.id from order_status_events e left join orders o on o.id=e.order_id where o.id is null or o.user_id=$1",
        [a.uid],
      )
    ).rowCount,
  ).toBe(0);
  expect(
    (
      await pool.query(
        "select i.id from order_items i left join orders o on o.id=i.order_id where o.id is null or o.user_id=$1",
        [a.uid],
      )
    ).rowCount,
  ).toBe(0);
  expect((await a.get("cart")).body.total).toBe(300);
  const facts = () =>
    pool.query(
      `select c.status, f.consumed_at is not null as consumed, count(i.id)::int as items from carts c join order_confirmations f on f.cart_id=c.id left join orders o on o.confirmation_id=f.id left join order_items i on i.order_id=o.id where c.user_id=$1 group by c.status,f.consumed_at`,
      [a.uid],
    );
  expect((await facts()).rows).toEqual([
    { status: "active", consumed: false, items: 0 },
  ]);
  await a.place(key).expect(200);
  expect((await facts()).rows).toEqual([
    { status: "submitted", consumed: true, items: 1 },
  ]);
});
test("profile and quantity changes serialize with placement, cancellation races catch-up", async () => {
  const { updateProfile } = await import("../packages/db/auth.js");
  const { trackOrder } = await import("../apps/server/src/commerce/orders.js");
  for (const profile of [true, false]) {
    const a = await shopper();
    await a.add().expect(200);
    const key = await a.preview();
    const [placed, changed] = await Promise.all([
      a.place(key),
      profile
        ? updateProfile(a.uid, { budget: 200 }).then(() => 200)
        : a.set(2).then((r) => r.status),
    ]);
    if (placed.status === 200) {
      expect(changed).toBe(profile ? 200 : 404);
      expect(placed.body.total).toBe(300);
    } else {
      expect(changed).toBe(200);
      expect(placed.body.error.code).toBe(
        profile ? "PROFILE_CHANGED" : "CONFIRMATION_INVALIDATED",
      );
      expect((await a.get("orders")).body.items).toEqual([]);
    }
  }
  const a = await shopper();
  await a.add().expect(200);
  const id: string = (await a.place(await a.preview()).expect(200)).body
    .order_id;
  const path = "orders/" + id;
  const [cancel] = await Promise.all([
    a.post(path + "/cancel"),
    trackOrder(a.uid, id, false, new Date(Date.now() + 100000)),
  ]);
  expect([200, 409]).toContain(cancel.status);
  expect((await a.get(path)).body.status).toBe(
    cancel.status === 200 ? "CANCELLED" : "DELIVERED",
  );
});

test("failed switches preserve pending previews and later requests cannot dilute rules", async () => {
  const a = await shopper({
    ...p,
    diet: "nonveg",
    allergens: [],
    budget: 4000,
  });
  await a
    .add({
      ...bowl,
      restrictions: { diet: "veg", allergens: ["Milk"], budget: 600 },
    })
    .expect(200);
  const before = (await a.get("cart")).body;
  const key = await a.preview();
  await a
    .post("cart/switch", { dish_id: "D9005", quantity: 1 })
    .expect(code("RESTAURANT_CLOSED"));
  for (const field of [
    { restaurant_id: "R902" },
    { approved: true },
    { user_id: randomUUID() },
    { unit_price: 1 },
  ])
    await a
      .post("cart/replace", { ...bowl, old_dish_id: "D9001", ...field })
      .expect(400);
  expect((await a.get("cart")).body).toEqual(before);
  const weak = { diet: "nonveg", allergens: [], budget: 5000 };
  const updated = (await a.add({ ...bowl, restrictions: weak }).expect(200))
    .body;
  expect(updated.cart_version).toBe(before.cart_version + 1);
  expect(updated.effective_budget).toBe(600);
  expect(updated.restrictions.allergens).toContain("dairy");
  await a.place(key).expect(code("CONFIRMATION_INVALIDATED"));
  await a.add({ ...bowl, restrictions: weak }).expect(code("BUDGET_EXCEEDED"));
  await a
    .add({ dish_id: "D9003", quantity: 1, restrictions: weak })
    .expect(code("DIET_VIOLATION"));
  await a
    .add({ dish_id: "D9004", quantity: 1, restrictions: weak })
    .expect(code("ALLERGEN_CONFLICT"));
});
test("2001 rupees needs separate approval even with sufficient budget", async () => {
  try {
    await pool.query("update dishes set price=2001 where id='D9001'");
    const a = await shopper();
    await a.add().expect(200);
    const key = await a.preview();
    await a.place(key).expect(code("EXTRA_CONFIRMATION_REQUIRED"));
    const limited = await shopper({ ...p, budget: 2000 });
    const error = (await limited.add().expect(422)).body.error;
    expect(error.details).toMatchObject({
      over_budget: 1,
      requires_extra_confirmation: true,
    });
  } finally {
    await seed(fixture);
  }
});
test("checkout waits for an in-flight price change and rejects the stale total", async () => {
  const a = await shopper();
  await a.add().expect(200);
  const key = await a.preview();
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("update dishes set price=310 where id='D9001'");
    const pending = a.place(key).then((r) => r.body.error?.code);
    let waiting = false;
    for (let n = 0; n < 100 && !waiting; n++) {
      await client.query("select pg_sleep(0.01), pg_stat_clear_snapshot()");
      waiting = (
        await client.query(
          "select exists(select from pg_stat_activity where pg_backend_pid()=any(pg_blocking_pids(pid))) as waiting",
        )
      ).rows[0].waiting;
    }
    await client.query("commit");
    expect(await pending).toBe("PRICE_CHANGED");
    expect(waiting).toBe(true);
    expect((await a.get("orders")).body.items).toEqual([]);
  } finally {
    await client.query("rollback");
    client.release();
    await seed(fixture);
  }
});
test("canonical multiline preview, independent approval boundary and restart from persisted schedule", async () => {
  const a = await shopper();
  await a.add({ dish_id: "D9004", quantity: 4 }).expect(200);
  await a.add({ ...bowl, quantity: 2 }).expect(200);
  const preview = (await a.post("orders/preview").expect(200)).body;
  expect(preview.cart.items.map((l: { dish_id: string }) => l.dish_id)).toEqual(
    ["D9001", "D9004"],
  );
  expect(preview.total).toBe(2000);
  expect(preview.requires_extra_confirmation).toBe(false);
  const id: string = (
    await a.place({ confirmation_id: preview.confirmation_id }).expect(200)
  ).body.order_id;
  const result = await pool.query(
    "select placed_at,step_ms from orders where id=$1",
    [id],
  );
  const { placed_at, step_ms } = result.rows[0];
  vi.resetModules();
  const { trackOrder } = await import("../apps/server/src/commerce/orders.js");
  const { pool: restarted } = await import("../packages/db/client.js");
  try {
    const resumed = await trackOrder(
      a.uid,
      id,
      false,
      new Date(placed_at.getTime() + step_ms * 2 + 1),
    );
    expect(resumed.history.map((e) => e.status)).toEqual([
      "PLACED",
      "ACCEPTED",
      "PREPARING",
    ]);
    await a.post("orders/" + id + "/cancel").expect(409);
  } finally {
    await restarted.end();
  }
});
