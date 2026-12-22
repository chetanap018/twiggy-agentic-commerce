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

export const dishId = z.string().regex(/^D\d{4}$/),
  orderId = z.uuid(),
  confirmationId = z.string().regex(/^[\w-]{43}$/);
export const restrictions = profile.omit({ city: true }).partial();
export const storedRules = z.strictObject({
  diets: diet.array().default([]),
  allergens: allergen.array().default([]),
  budget: positive.optional(),
});
export const quantity = positive.max(50);
export const edit = z.strictObject({
  quantity,
  restrictions: restrictions.optional(),
});
export const add = edit.extend({ dish_id: dishId });
export const replace = add.extend({ old_dish_id: dishId });
export const place = z.strictObject({ confirmation_id: confirmationId });
export const pagination = z.strictObject({
  page: positive.max(10000),
  limit: positive.max(50),
});
export const historyQuery = z
  .strictObject({ page: integer.default(1), limit: integer.default(20) })
  .pipe(pagination);
const line = z.strictObject({
  dish_id: dishId,
  name: z.string(),
  quantity,
  unit_price: positive,
  line_total: positive,
  allergens: allergen.array(),
  veg_type: z.enum(["veg", "egg", "nonveg"]),
  jain_friendly: z.boolean(),
  prep_minutes: positive,
});
export const snapshot = z.strictObject({
  user_id: z.uuid(),
  profile_version: positive,
  cart_id: z.uuid(),
  cart_version: positive,
  restaurant_id: z.string(),
  restaurant_name: z.string(),
  items: line.array().min(1).max(200),
  total: positive,
  estimated_delivery_minutes: positive,
  effective_budget: positive,
  default_budget: positive,
  restrictions: storedRules,
  requires_extra_confirmation: z.boolean(),
  checkout_eligible: z.literal(true),
  delivery: z.strictObject({
    city,
    address: z.string(),
    latitude: lat,
    longitude: lng,
    simulated: z.boolean(),
  }),
});
export const previewResponse = place.extend({
  expires_at: z.iso.datetime(),
  cart: snapshot.omit({ user_id: true }),
  total: positive,
  estimated_delivery_minutes: positive,
  requires_extra_confirmation: z.boolean(),
  approval_status: z.literal("pending"),
  next_action: z.enum(["approve_extra", "place_order"]),
});
const phase = z.enum([
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
]);
export const tracking = z.strictObject({
  order_id: orderId,
  restaurant_id: z.string(),
  restaurant_name: z.string(),
  items: line.array(),
  total: positive,
  status: phase,
  estimated_delivery_minutes: positive,
  placed_at: z.iso.datetime(),
  history: z
    .strictObject({ status: phase, created_at: z.iso.datetime() })
    .array(),
  cancellable: z.boolean(),
  progress_percent: z.int().min(0).max(100),
});
export const cancellation = tracking.extend({ status: z.literal("CANCELLED") });
export const commerceCode = z.enum([
  "ADDRESS_REQUIRED",
  "ALLERGEN_CONFLICT",
  "APPROVAL_REQUIRED",
  "AUTH_REQUIRED",
  "BUDGET_EXCEEDED",
  "CART_CHANGED",
  "CART_EMPTY",
  "CART_RESTAURANT_CONFLICT",
  "CONFIRMATION_ALREADY_USED",
  "CONFIRMATION_EXPIRED",
  "CONFIRMATION_INVALID",
  "CONFIRMATION_INVALIDATED",
  "DIET_VIOLATION",
  "DISH_NOT_FOUND",
  "EXTRA_CONFIRMATION_REQUIRED",
  "INVALID_APPROVAL",
  "ORDER_NOT_CANCELLABLE",
  "ORDER_NOT_FOUND",
  "PRICE_CHANGED",
  "PROFILE_CHANGED",
  "QUANTITY_LIMIT_EXCEEDED",
  "RESTAURANT_CLOSED",
  "RESTAURANT_NOT_FOUND",
  "WRONG_CITY",
]);
export const domainError = z.strictObject({
  code: commerceCode,
  request_id: z.uuid(),
  details: z.record(z.string(), z.union([z.number(), z.boolean()])).optional(),
});
