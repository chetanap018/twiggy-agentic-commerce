import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import {
  add,
  replace,
  snapshot,
} from "../../../../packages/contracts/index.js";
import { db } from "../../../../packages/db/client.js";
import {
  profiles,
  users,
  carts,
  items,
  dishes,
  restaurants,
  confirmations as c,
} from "../../../../packages/db/schema.js";
import { distance, eta, eligible, conflicts } from "../search.js";
import {
  Failure,
  merge,
  extra,
  checkCost,
  requireRestaurant,
  effectiveBudget,
  checkoutItems,
  translateConflict,
} from "./policies.js";

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Action =
  | { kind: "add" | "set" | "switch"; input: z.infer<typeof add> }
  | { kind: "replace"; input: z.infer<typeof replace> }
  | { kind: "remove"; id: string }
  | { kind: "clear" | "view" };
export async function invalidate(tx: Tx, user: string, id: string) {
  await tx
    .update(c)
    .set({ invalidated_at: sql`clock_timestamp()` })
    .where(
      and(
        eq(c.user_id, user),
        eq(c.cart_id, id),
        isNull(c.consumed_at),
        isNull(c.invalidated_at),
      ),
    );
}
export async function lockCart(tx: Tx, user: string) {
  const [{ p, type }] = await tx
    .select({ p: profiles, type: users.account_type })
    .from(profiles)
    .innerJoin(users, eq(users.id, profiles.user_id))
    .where(eq(profiles.user_id, user))
    .for("update", { of: profiles });
  const [cart] = await tx
    .select()
    .from(carts)
    .where(and(eq(carts.user_id, user), eq(carts.status, "active")))
    .for("update");
  return { p, type, cart };
}
type Locked = Awaited<ReturnType<typeof lockCart>>;
export async function inspect(
  tx: Tx,
  { p, type, cart }: Locked,
  action: Action = { kind: "view" },
) {
  const user = p.user_id;
  const original = cart
    ? await tx
        .select()
        .from(items)
        .where(eq(items.cart_id, cart.id))
        .orderBy(items.dish_id)
        .for("update")
    : [];
  const qty = new Map(original.map((l) => [l.dish_id, l.quantity]));
  let recovery = false;
  const input = "input" in action ? action.input : undefined;
  if (action.kind === "clear" || action.kind === "switch") qty.clear();
  if (action.kind === "replace" || action.kind === "remove") {
    const id = action.kind === "replace" ? action.input.old_dish_id : action.id;
    if (!qty.delete(id)) throw new Failure("DISH_NOT_FOUND", 404);
    recovery = action.kind === "remove";
  }
  if (input) {
    const old = qty.get(input.dish_id) ?? 0;
    if (action.kind === "set" && !old) throw new Failure("DISH_NOT_FOUND", 404);
    recovery =
      action.kind === "set" && input.quantity < old && !input.restrictions;
    qty.set(input.dish_id, input.quantity + (action.kind === "set" ? 0 : old));
  }
  const rules = merge(cart?.restrictions ?? {}, input?.restrictions);
  const abandon = async () => {
    if (!cart) return;
    await tx
      .update(carts)
      .set({ status: "abandoned", version: cart.version + 1 })
      .where(and(eq(carts.id, cart.id), eq(carts.user_id, user)));
    await invalidate(tx, user, cart.id);
  };
  const effective = merge(qty.size ? rules : {}, {
    diet: p.diet,
    allergens: p.allergens,
  });
  const base = {
    restrictions: effective,
    default_budget: p.default_budget,
    effective_budget: effectiveBudget(p.default_budget, effective.budget),
  };
  if (!qty.size) {
    if (action.kind !== "view") await abandon();
    return {
      ...base,
      cart_id: null,
      cart_version: null,
      restaurant_id: null,
      restaurant_name: null,
      items: [],
      total: 0,
      estimated_delivery_minutes: null,
      checkout_eligible: false,
      requires_extra_confirmation: false,
    };
  }
  // Discover the parent before taking shared catalogue locks. Verify it again below.
  const fresh = !cart || action.kind === "switch";
  const rid = fresh
    ? (
        await tx
          .select({ rid: dishes.restaurant_id })
          .from(dishes)
          .where(eq(dishes.id, [...qty.keys()][0]))
      )[0]?.rid
    : cart.restaurant_id;
  if (!rid) throw new Failure("DISH_NOT_FOUND", 404);
  const [r] = await tx
    .select({
      id: restaurants.id,
      name: restaurants.name,
      city: restaurants.city,
      open: restaurants.is_open,
      lat: restaurants.lat,
      lng: restaurants.lng,
    })
    .from(restaurants)
    .where(eq(restaurants.id, rid))
    .for("share");
  if (!r) throw new Failure("RESTAURANT_NOT_FOUND", 404);
  const ids = [...new Set([...qty.keys(), ...original.map((l) => l.dish_id)])];
  const menu = await tx
    .select()
    .from(dishes)
    .where(inArray(dishes.id, ids))
    .orderBy(dishes.id)
    .for("share");
  if (menu.length !== ids.length) throw new Failure("DISH_NOT_FOUND", 404);
  const selected = menu.filter((d) => qty.has(d.id));
  requireRestaurant(rid, selected);
  const current = original.reduce(
    (s, l) =>
      s + l.quantity * (menu.find((d) => d.id === l.dish_id)?.price ?? 0),
    0,
  );
  const rows = selected.map((d) => ({ ...d, quantity: qty.get(d.id) ?? 0 }));
  const issue = !r.open
    ? new Failure("RESTAURANT_CLOSED")
    : r.city !== p.city
      ? new Failure("WRONG_CITY", 422)
      : rows.some((d) => effective.diets.some((rule) => !eligible(d, rule)))
        ? new Failure("DIET_VIOLATION", 422)
        : rows.some((d) => conflicts(d.allergens, effective.allergens))
          ? new Failure("ALLERGEN_CONFLICT", 422)
          : checkCost(rows, base.effective_budget, current);
  if (issue && action.kind !== "view" && !recovery) throw issue;
  const address =
    p.address ?? (type === "eval" ? "Simulated city reference" : null);
  const problem =
    issue ?? (!address ? new Failure("ADDRESS_REQUIRED", 422) : undefined);
  let active = cart;
  if (action.kind !== "view") {
    if (fresh) {
      await abandon();
      [active] = await tx
        .insert(carts)
        .values({ user_id: user, restaurant_id: rid, restrictions: rules })
        .returning();
    } else {
      [active] = await tx
        .update(carts)
        .set({ version: cart.version + 1, restrictions: rules })
        .where(and(eq(carts.id, cart.id), eq(carts.user_id, user)))
        .returning();
      await invalidate(tx, user, cart.id);
      await tx.delete(items).where(eq(items.cart_id, cart.id));
    }
    await tx.insert(items).values(
      rows.map((d) => ({
        cart_id: active.id,
        restaurant_id: rid,
        dish_id: d.id,
        quantity: d.quantity,
      })),
    );
  }
  const lines = rows.map(
    ({
      id,
      name,
      price,
      quantity,
      allergens,
      veg_type,
      jain_friendly,
      prep_minutes,
    }) => ({
      dish_id: id,
      name,
      unit_price: price,
      quantity,
      line_total: price * quantity,
      allergens: [...allergens].sort(),
      veg_type,
      jain_friendly,
      prep_minutes,
    }),
  );
  const total = lines.reduce((s, l) => s + l.line_total, 0);
  return {
    ...base,
    cart_id: active.id,
    cart_version: active.version,
    restaurant_id: rid,
    restaurant_name: r.name,
    items: lines,
    total,
    estimated_delivery_minutes: eta(
      distance(p.latitude, p.longitude, r.lat, r.lng),
      ...rows.map((d) => d.prep_minutes),
    ),
    requires_extra_confirmation: extra(total),
    checkout_eligible: !problem,
    ...(problem ? { reason: problem.code } : {}),
    delivery: {
      city: p.city,
      address,
      latitude: p.latitude,
      longitude: p.longitude,
      simulated: !p.address,
    },
  };
}
export function cartService(user: string, action: Action = { kind: "view" }) {
  return db
    .transaction(async (tx) => inspect(tx, await lockCart(tx, user), action))
    .catch(translateConflict);
}
export async function validated(tx: Tx, state: Locked) {
  const cart = await inspect(tx, state);
  const items = checkoutItems(cart.items);
  if ("reason" in cart && cart.reason) throw new Failure(cart.reason, 422);
  return snapshot.parse({
    ...cart,
    items,
    user_id: state.p.user_id,
    profile_version: state.p.profile_version,
  });
}
