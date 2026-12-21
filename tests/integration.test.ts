import { test, expect, beforeAll, afterAll, vi } from "vitest";
import request from "supertest";
import { randomUUID } from "node:crypto";
import { isolatedDatabase } from "./database.js";
import { fixture } from "./fixtures.js";
import { centers, city, diet } from "../packages/contracts/index.js";

const { pool, close } = await isolatedDatabase();
afterAll(close);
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
