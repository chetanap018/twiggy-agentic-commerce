import type { z } from "zod";
import {
  centers,
  type query,
  type diet,
} from "../../../packages/contracts/index.js";
import type { Identity } from "../../../packages/db/auth.js";
import type { catalogue } from "../../../packages/db/catalogue.js";
type Rows = Awaited<ReturnType<typeof catalogue>>;
type Dish = Rows[number]["dish"];
export function eligible(d: Dish, rule?: z.infer<typeof diet>) {
  switch (rule) {
    case "jain":
      return d.veg_type === "veg" && d.jain_friendly;
    case "veg":
      return d.veg_type === "veg";
    case "eggetarian":
      return d.veg_type !== "nonveg";
    default:
      return true;
  }
}
export const conflicts = (listed: string[], excluded: string[]) =>
  listed.some((a) => excluded.includes(a));
export function distance(a: number, b: number, c: number, d: number) {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((c - a) * rad) / 2) ** 2 +
    Math.cos(a * rad) * Math.cos(c * rad) * Math.sin(((d - b) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}
export const travel = (km: number) => Math.ceil((km * 60) / 25);
export const eta = (km: number, ...prep: number[]) =>
  Math.max(...prep) + travel(km);
export function total(lines: { price: number; quantity: number }[]) {
  let sum = 0;
  for (const { price, quantity } of lines) {
    if (
      !Number.isSafeInteger(price) ||
      !Number.isSafeInteger(quantity) ||
      Math.min(price, quantity) < 1
    )
      throw RangeError();
    sum += price * quantity;
    if (sum > 2147483647) throw RangeError();
  }
  return sum;
}
const matches = (s: string, q?: string) =>
  !q || s.toLowerCase().includes(q.toLowerCase());
export function search(
  rows: Rows,
  q: z.infer<typeof query>,
  user?: Identity,
  restaurantId?: string,
  dishId?: string,
  group = false,
) {
  const blocked = [...(user?.allergens ?? []), ...(q.allergens ?? [])];
  const seen = new Set<string>();
  const found = [];
  for (const { restaurant: r, dish: d } of rows) {
    if (
      (restaurantId && restaurantId !== r.id) ||
      (dishId && dishId !== d.id) ||
      seen.has(r.id)
    )
      continue;
    if (
      (user && r.city !== user.city) ||
      (q.city && q.city !== r.city) ||
      (q.is_open !== undefined && q.is_open !== r.is_open)
    )
      continue;
    if (
      !matches(r.name, q.restaurant_name) ||
      !matches(r.cuisine, q.cuisine) ||
      !matches(d.name, q.dish_name) ||
      ![r.name, r.cuisine, d.name].some((s) => matches(s, q.q))
    )
      continue;
    if (
      !eligible(d, user?.diet) ||
      !eligible(d, q.diet) ||
      conflicts(d.allergens, blocked)
    )
      continue;
    if (
      (q.jain_friendly !== undefined &&
        q.jain_friendly !== eligible(d, "jain")) ||
      (q.spice_level !== undefined && q.spice_level !== d.spice_level) ||
      d.price > (q.max_price ?? Infinity) ||
      (group ? r.rating : d.rating) < (q.min_rating ?? 0)
    )
      continue;
    const [lat, lng] = centers[r.city];
    const minutes = eta(
      distance(r.lat, r.lng, user?.latitude ?? lat, user?.longitude ?? lng),
      d.prep_minutes,
    );
    if (minutes > (q.max_eta ?? Infinity)) continue;
    if (group) seen.add(r.id);
    found.push(group ? r : { ...d, restaurant: r, eta_minutes: minutes });
  }
  return {
    total: found.length,
    page: q.page,
    limit: q.limit,
    items: found.slice((q.page - 1) * q.limit, q.page * q.limit),
  };
}
