import { z } from "zod";
export const centers = {
  Bengaluru: [12.9716, 77.5946],
  Mumbai: [19.076, 72.8777],
  Delhi: [28.6139, 77.209],
  Hyderabad: [17.385, 78.4867],
  Chennai: [13.0827, 80.2707],
  Pune: [18.5204, 73.8567],
} as const;
export const city = z.enum([
  "Bengaluru",
  "Mumbai",
  "Delhi",
  "Hyderabad",
  "Chennai",
  "Pune",
]);
export const diet = z.enum(["veg", "jain", "eggetarian", "nonveg"]);
export const allergen = z.enum([
  "peanut",
  "tree_nut",
  "dairy",
  "gluten",
  "soy",
  "egg",
  "shellfish",
]);
export function normalize(value: string) {
  const key = value
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, "_");
  return (
    new Map(
      Object.entries({
        peanuts: "peanut",
        groundnut: "peanut",
        tree_nuts: "tree_nut",
        treenut: "tree_nut",
        milk: "dairy",
        soya: "soy",
        eggs: "egg",
        shell_fish: "shellfish",
      }),
    ).get(key) ?? key
  );
}
const allergies = z
  .array(z.string().max(64).transform(normalize).pipe(allergen))
  .max(32)
  .transform((a) => [...new Set(a)]);
export const label = z.string().trim().min(1).max(200);
export const lat = z.number().min(-90).max(90),
  lng = z.number().min(-180).max(180);
export const positive = z.int().positive().max(2147483647);
export const profile = z.strictObject({
  city,
  diet,
  allergens: allergies,
  budget: positive.optional(),
});
export const patch = profile
  .partial()
  .extend({
    display_name: label.optional(),
    address: label.nullable().optional(),
    latitude: lat.optional(),
    longitude: lng.optional(),
  })
  .refine(
    (p) =>
      Object.keys(p).length > 0 &&
      (p.latitude === undefined) === (p.longitude === undefined),
  );
export const credentials = z.strictObject({
  email: z.email().max(254).toLowerCase(),
  password: z.string().min(10).max(128),
});
const integer = z.string().regex(/^\d+$/).transform(Number).pipe(positive);
const flag = z.enum(["true", "false"]).transform((x) => x === "true");
export const query = z
  .strictObject({
    city,
    diet,
    cuisine: label,
    restaurant_name: label,
    dish_name: label,
    q: label,
    jain_friendly: flag,
    is_open: flag,
    allergens: label.transform((x) => x.split(",")).pipe(allergies),
    max_price: integer,
    max_eta: integer,
    min_rating: z
      .string()
      .regex(/^[0-5](\.\d+)?$/)
      .transform(Number)
      .pipe(z.number().max(5)),
    spice_level: z
      .string()
      .regex(/^[0-5]$/)
      .transform(Number),
  })
  .partial()
  .extend({
    page: integer.pipe(z.number().max(10000)).default(1),
    limit: integer.pipe(z.number().max(100)).default(20),
  });
