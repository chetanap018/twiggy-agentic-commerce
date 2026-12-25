// Explicit opt-in simulated checkout. Output contains counts and protocol metadata only.
import { connect } from "../apps/server/src/mcp/client.js";
import { input } from "../apps/server/src/mcp/contracts.js";
import { z } from "zod";
import { fileURLToPath } from "node:url";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
const origin = process.env.SMOKE_ORIGIN;
async function check() {
  if (
    !origin ||
    (!origin.startsWith("https://") &&
      !(
        process.env.NODE_ENV === "test" &&
        /^http:\/\/127\.0\.0\.1:\d+$/.test(origin)
      )) ||
    new URL(origin).origin !== origin
  )
    throw Error();
  const endpoint = origin + "/mcp";
  if (
    !(await fetch(origin + "/api/health", { redirect: "error" })).ok ||
    (await fetch(endpoint, { method: "POST", redirect: "error" })).status !==
      401
  )
    throw Error();
  async function user() {
    const r = await fetch(origin + "/api/eval/token", {
      method: "POST",
      redirect: "error",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        city: "Bengaluru",
        diet: "veg",
        allergens: ["peanut"],
        budget: 500,
      }),
    });
    if (!r.ok) throw Error();
    const { token } = z
      .strictObject({ token: z.string().min(32) })
      .parse(await r.json());
    return connect(
      token,
      endpoint,
      process.env.SMOKE_MODE === "auto" ? "auto" : "legacy",
    );
  }
  const a = await user();
  try {
    if (
      a.tools.length !== 14 ||
      !Object.keys(input).every((name) =>
        a.tools.some((t) => t.name === name && t.inputSchema && t.outputSchema),
      )
    )
      throw Error();
    const restaurant = (
      await a.call("search_restaurants", { is_open: true, max_price: 500 })
    ).items[0];
    const dish = (
      await a.call("get_menu", {
        restaurant_id: restaurant.restaurant_id,
        max_price: 500,
      })
    ).items[0];
    await a.call("add_to_cart", { dish_id: dish.dish_id });
    const cart = await a.call("view_cart", {});
    const b = await user();
    try {
      if (
        (await b.call("view_cart", {})).total ||
        cart.total !== dish.price ||
        cart.items.length !== 1
      )
        throw Error();
      const p = await a.call("preview_order", {});
      if (
        p.total !== cart.total ||
        p.requires_extra_confirmation ||
        p.cart.items[0].dish_id !== dish.dish_id
      )
        throw Error();
      const deny = async (fn: () => Promise<unknown>) => {
        try {
          await fn();
        } catch (e) {
          if (
            e instanceof Error &&
            /CONFIRMATION|ORDER_NOT_FOUND|CART_CHANGED/.test(e.message)
          )
            return;
        }
        throw Error();
      };
      await deny(() =>
        a.call("place_order", { confirmation_id: "x".repeat(43) }),
      );
      let placed = false;
      if (
        process.env.SMOKE_CONSENT === "one-simulated-order-under-501" &&
        p.total <= 500
      ) {
        const args = { confirmation_id: p.confirmation_id };
        const { order_id } = await a.call("place_order", args);
        if ((await a.call("track_order", { order_id })).total !== p.total)
          throw Error();
        await deny(() => a.call("place_order", args));
        await deny(() => b.call("track_order", { order_id }));
        if ((await a.call("recent_orders", {})).items.length !== 1)
          throw Error();
        await a.call("cancel_order", { order_id });
        placed = true;
      }
      let dir = dirname(
        fileURLToPath(import.meta.resolve("@modelcontextprotocol/client")),
      );
      for (let i = 0; i < 6; i++) {
        const manifest = existsSync(join(dir, "package.json"))
          ? JSON.parse(readFileSync(join(dir, "package.json"), "utf8"))
          : null;
        if (manifest?.name === "@modelcontextprotocol/client") {
          console.log({
            endpoint,
            client: manifest.name,
            version: manifest.version,
            protocol: a.version,
            tools: a.tools.length,
            placed,
          });
          return;
        }
        dir = dirname(dir);
      }
      throw Error();
    } finally {
      await b.close();
    }
  } finally {
    await a.close();
  }
}
check().catch(() => {
  console.error(
    "HTTPS check failed. Inspect test account state before another checkout.",
  );
  process.exitCode = 1;
});
