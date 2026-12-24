import { z } from "zod";
import * as c from "../../../../packages/contracts/index.js";
const restaurant_id = z.string().regex(/^R\d{3}$/);
const rating = z.number().min(0).max(5),
  spice = z.int().min(0).max(5);
export const filters = z
  .strictObject({
    city: c.city,
    diet: c.diet,
    allergens: c.allergen.array().max(32),
    q: c.label,
    cuisine: c.label,
    dish_name: c.label,
    restaurant_name: c.label,
    jain_friendly: z.boolean(),
    is_open: z.boolean().describe("Defaults to open restaurants"),
    max_price: c.positive.describe("Unit price in INR"),
    budget: c.positive.describe("Maximum proposed line cost in INR"),
    quantity: c.quantity.describe("Units for affordability, default one"),
    min_restaurant_rating: rating,
    min_rating: rating.describe("Minimum dish rating"),
    max_eta: c.positive.describe("Minutes including preparation"),
    spice_level: spice,
    min_spice_level: spice,
    max_spice_level: spice,
    ...c.pagination.shape,
  })
  .partial();
const restaurant = z.object({
  restaurant_id,
  name: z.string(),
  city: c.city,
  cuisine: z.string(),
  rating,
  is_open: z.boolean(),
});
const dish = z.object({
  dish_id: c.dishId,
  name: z.string(),
  price: c.positive,
  veg_type: z.enum(["veg", "egg", "nonveg"]),
  jain_friendly: z.boolean(),
  spice_level: spice,
  allergens: c.allergen.array(),
  rating,
  prep_minutes: c.positive,
  estimated_delivery_minutes: c.positive,
});
const page = c.pagination.extend({ total: z.int().nonnegative() });
const cart = c.snapshot
  .omit({ user_id: true, profile_version: true, delivery: true })
  .strip()
  .extend({
    checkout_eligible: z.boolean(),
    reason: c.commerceCode.optional(),
  });
const emptyCart = cart.extend({
  cart_id: z.null(),
  cart_version: z.null(),
  restaurant_id: z.null(),
  restaurant_name: z.null(),
  items: z.tuple([]),
  total: z.literal(0),
  estimated_delivery_minutes: z.null(),
  checkout_eligible: z.literal(false),
  requires_extra_confirmation: z.literal(false),
});
const cartResult = z.union([cart, emptyCart]);
const empty = z.strictObject({}),
  order = z.strictObject({ order_id: c.orderId });
// Use the same finite allergen vocabulary for discovery and mutations.
const restrictions = c.restrictions
  .extend({ allergens: filters.shape.allergens })
  .optional();
const edit = c.add.extend({ restrictions });
export const input = {
  recent_orders: z.strictObject({}),
  search_restaurants: filters,
  get_menu: filters.extend({ restaurant_id }),
  add_to_cart: edit.extend({ quantity: c.quantity.default(1) }),
  view_cart: empty,
  preview_order: empty,
  place_order: c.place,
  track_order: order,
  cancel_order: order,
  update_cart_item: edit,
  replace_cart_item: c.replace.extend({ restrictions }),
  remove_from_cart: c.add.pick({ dish_id: true }),
  clear_cart: empty,
  switch_restaurant: edit,
};
export const output = {
  recent_orders: z.object({ items: c.tracking.array().max(10) }),
  search_restaurants: page.extend({
    items: restaurant
      .extend({ matching_count: c.positive, dishes: dish.array().max(5) })
      .array(),
  }),
  get_menu: restaurant.extend({ ...page.shape, items: dish.array() }),
  add_to_cart: cartResult,
  view_cart: cartResult,
  preview_order: c.previewResponse,
  place_order: order.extend({ status: z.literal("PLACED"), total: c.positive }),
  track_order: c.tracking,
  cancel_order: c.cancellation,
  update_cart_item: cartResult,
  replace_cart_item: cartResult,
  remove_from_cart: cartResult,
  clear_cart: cartResult,
  switch_restaurant: cartResult,
};
