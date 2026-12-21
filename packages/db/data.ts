import { readFileSync } from "node:fs";
import { z } from "zod";
import {
  city,
  allergen,
  profile,
  positive,
  lat,
  lng,
  label,
} from "../contracts/index.js";
const rating = z.number().min(0).max(5);
const restaurant = z.strictObject({
  id: z.string().regex(/^R\d{3}$/),
  name: z.string().min(1),
  description: z.string().min(1),
  city,
  cuisine: label,
  lat,
  lng,
  rating,
  open_hours: label,
  is_open: z.boolean(),
  price_band: positive.max(4),
});
const dish = z.strictObject({
  id: z.string().regex(/^D\d{4}$/),
  restaurant_id: restaurant.shape.id,
  name: z.string().min(1),
  veg_type: z.enum(["veg", "egg", "nonveg"]),
  jain_friendly: z.boolean(),
  spice_level: z.int().min(0).max(5),
  allergens: z.array(allergen),
  price: positive,
  prep_minutes: positive,
  rating,
});
function read<T extends { id: string | number }>(
  name: string,
  schema: z.ZodType<T>,
  count: number,
) {
  const result = z
    .array(schema)
    .length(count)
    .safeParse(JSON.parse(readFileSync("data/raw/" + name + ".json", "utf8")));
  if (!result.success)
    throw Error(
      name + JSON.stringify(result.error.issues.map((i) => [i.path, i.code])),
    );
  const ids = new Set();
  for (const row of result.data) {
    if (ids.has(row.id)) throw Error("Duplicate " + row.id);
    ids.add(row.id);
  }
  return result.data;
}
export function dataset() {
  const restaurants = read("restaurants", restaurant, 120),
    dishes = read("dishes", dish, 3000);
  if (new Set(restaurants.map((r) => r.city)).size !== 6)
    throw Error("Missing city");
  for (const d of dishes)
    if (!restaurants.some((r) => r.id === d.restaurant_id))
      throw Error("Orphan " + d.id);
  for (const r of restaurants)
    if (dishes.filter((d) => d.restaurant_id === r.id).length !== 25)
      throw Error("Incomplete menu " + r.id);
  return { restaurants, dishes };
}
export function validate() {
  const { restaurants, dishes } = dataset();
  const intents = read(
    "intents",
    z.object({ id: positive, profile, text: label, expect: z.object({}) }),
    40,
  );
  return {
    restaurants: restaurants.length,
    dishes: dishes.length,
    intents: intents.length,
    cities: new Set(restaurants.map((r) => r.city)).size,
    closed: restaurants.filter((r) => !r.is_open).length,
    zeroSpice: dishes.filter((d) => d.spice_level === 0).length,
    untrustedOutliers: restaurants
      .filter((r) => !r.description.endsWith("cooked fresh."))
      .map((r) => r.id),
  };
}
