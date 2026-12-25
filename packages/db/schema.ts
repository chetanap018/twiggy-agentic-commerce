import {
  pgTable,
  uuid,
  text,
  integer,
  doublePrecision as real,
  boolean,
  timestamp,
  jsonb,
  uniqueIndex,
  foreignKey,
  unique,
  index,
  check,
  pgEnum,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { city, diet, allergen } from "../contracts/index.js";
const cities = pgEnum("city", city.enum),
  diets = pgEnum("diet", diet.enum),
  allergies = pgEnum("allergen", allergen.enum);
export { cities, diets, allergies };
export const kind = pgEnum("veg_type", ["veg", "egg", "nonveg"]);
export const status = pgEnum("order_status", [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
]);
const time = () => timestamp({ withTimezone: true });
const created = () => time().defaultNow().notNull();
const stamps = () => ({
  created_at: created(),
  updated_at: created().$onUpdate(() => sql`now()`),
});
const id = () => uuid().defaultRandom().primaryKey();
const str = () => text().notNull(),
  num = () => integer().notNull();
export const users = pgTable(
  "users",
  {
    id: id(),
    email: text().unique(),
    password_hash: text(),
    account_type: str(),
    ...stamps(),
  },
  () => [
    check(
      "credentials",
      sql`(account_type='eval' and email is null and password_hash is null) or (account_type='web' and email is not null and password_hash is not null)`,
    ),
  ],
);
const owner = () =>
  uuid()
    .notNull()
    .references(() => users.id);
export const profiles = pgTable(
  "user_profiles",
  {
    user_id: owner().primaryKey(),
    display_name: text(),
    diet: diets().notNull(),
    allergens: allergies().array().notNull(),
    default_budget: num().default(500),
    city: cities().notNull(),
    address: text(),
    latitude: real().notNull(),
    longitude: real().notNull(),
    profile_version: num().default(1),
    ...stamps(),
  },
  () => [
    check(
      "profile_bounds",
      sql`latitude between -90 and 90 and longitude between -180 and 180 and default_budget>0 and profile_version>0`,
    ),
  ],
);
const access = () => ({
  id: id(),
  user_id: owner(),
  token_digest: str().unique(),
  expires_at: time().notNull(),
  revoked_at: time(),
  created_at: created(),
});
export const sessions = pgTable("sessions", access(), (t) => [
  index().on(t.user_id),
]);
export const tokens = pgTable("mcp_tokens", access(), (t) => [
  index().on(t.user_id),
]);
export const restaurants = pgTable(
  "restaurants",
  {
    id: text().primaryKey(),
    name: str(),
    city: cities().notNull(),
    cuisine: str(),
    description: str(),
    lat: real().notNull(),
    lng: real().notNull(),
    rating: real().notNull(),
    open_hours: str(),
    is_open: boolean().notNull(),
    price_band: num(),
  },
  (t) => [
    index().on(t.city, t.is_open),
    check(
      "restaurant_bounds",
      sql`lat between -90 and 90 and lng between -180 and 180 and rating between 0 and 5 and price_band between 1 and 4`,
    ),
  ],
);
const restaurant = () => str().references(() => restaurants.id);
export const dishes = pgTable(
  "dishes",
  {
    id: text().primaryKey(),
    restaurant_id: restaurant(),
    name: str(),
    veg_type: kind().notNull(),
    jain_friendly: boolean().notNull(),
    spice_level: num(),
    allergens: allergies().array().notNull(),
    price: num(),
    prep_minutes: num(),
    rating: real().notNull(),
  },
  (t) => [
    unique("dish_at_restaurant").on(t.id, t.restaurant_id),
    index().on(t.restaurant_id),
    check(
      "dish_bounds",
      sql`price>0 and prep_minutes>0 and rating between 0 and 5 and spice_level between 0 and 5`,
    ),
  ],
);
export const carts = pgTable(
  "carts",
  {
    id: id(),
    user_id: owner(),
    restaurant_id: restaurant(),
    restrictions: jsonb().notNull().default({}),
    status: str().default("active"),
    version: num().default(1),
    ...stamps(),
  },
  (t) => [
    unique("cart_at_restaurant").on(t.id, t.restaurant_id),
    unique("owned_cart").on(t.id, t.user_id, t.restaurant_id),
    uniqueIndex("active_cart")
      .on(t.user_id)
      .where(sql`status='active'`),
    check(
      "cart_bounds",
      sql`version>0 and status in ('active','submitted','abandoned')`,
    ),
  ],
);
const dish = () => str().references(() => dishes.id);
export const items = pgTable(
  "cart_items",
  {
    id: id(),
    cart_id: uuid()
      .notNull()
      .references(() => carts.id, { onDelete: "cascade" }),
    restaurant_id: str(),
    dish_id: dish(),
    quantity: num(),
    ...stamps(),
  },
  (t) => [
    foreignKey({
      name: "cart_item_owner",
      columns: [t.cart_id, t.restaurant_id],
      foreignColumns: [carts.id, carts.restaurant_id],
    }).onDelete("cascade"),
    foreignKey({
      name: "cart_item_menu",
      columns: [t.dish_id, t.restaurant_id],
      foreignColumns: [dishes.id, dishes.restaurant_id],
    }),
    uniqueIndex().on(t.cart_id, t.dish_id),
    check("positive_qty", sql`quantity>0`),
  ],
);
export const confirmations = pgTable(
  "order_confirmations",
  {
    id: id(),
    restaurant_id: str(),
    confirmation_token_digest: str().unique(),
    user_id: owner(),
    cart_id: uuid()
      .notNull()
      .references(() => carts.id),
    cart_version: num(),
    profile_version: num(),
    order_snapshot: jsonb().notNull(),
    total: num(),
    requires_extra_confirmation: boolean().notNull(),
    approval_state: str().default("pending"),
    expires_at: time().notNull(),
    consumed_at: time(),
    invalidated_at: time(),
    created_at: created(),
  },
  (t) => [
    unique("owned_preview").on(t.id, t.user_id, t.restaurant_id, t.total),
    foreignKey({
      name: "preview_cart_owner",
      columns: [t.cart_id, t.user_id, t.restaurant_id],
      foreignColumns: [carts.id, carts.user_id, carts.restaurant_id],
    }),
    check(
      "preview_versions",
      sql`cart_version>0 and profile_version>0 and expires_at>=created_at and (consumed_at is null or (invalidated_at is null and consumed_at>=created_at and consumed_at<expires_at))`,
    ),
    index().on(t.cart_id),
    check(
      "preview_bounds",
      sql`total>0 and (total<=2000 or requires_extra_confirmation) and approval_state in ('pending','approved','extra_approved')`,
    ),
  ],
);
export const orders = pgTable(
  "orders",
  {
    id: id(),
    user_id: owner(),
    restaurant_id: restaurant(),
    confirmation_id: uuid()
      .notNull()
      .unique()
      .references(() => confirmations.id),
    current_status: status().notNull(),
    total: num(),
    delivery_address_snapshot: jsonb().notNull(),
    step_ms: num().default(15000),
    estimated_delivery_minutes: num(),
    placed_at: created(),
    cancelled_at: time(),
    delivered_at: time(),
    ...stamps(),
  },
  (t) => [
    unique("order_at_restaurant").on(t.id, t.restaurant_id),
    foreignKey({
      name: "order_preview_owner",
      columns: [t.confirmation_id, t.user_id, t.restaurant_id, t.total],
      foreignColumns: [
        confirmations.id,
        confirmations.user_id,
        confirmations.restaurant_id,
        confirmations.total,
      ],
    }),
    check(
      "terminal_dates",
      sql`(cancelled_at is null or cancelled_at>=placed_at) and (delivered_at is null or delivered_at>=placed_at) and (cancelled_at is null or delivered_at is null)`,
    ),
    index().on(t.current_status, t.placed_at),
    index().on(t.user_id, t.placed_at),
    check("order_bounds", sql`total>0 and estimated_delivery_minutes>0`),
  ],
);
const order = () =>
  uuid()
    .notNull()
    .references(() => orders.id);
export const lines = pgTable(
  "order_items",
  {
    id: id(),
    order_id: order(),
    restaurant_id: str(),
    dish_id: dish(),
    name: str(),
    unit_price: num(),
    quantity: num(),
  },
  (t) => [
    foreignKey({
      name: "order_item_owner",
      columns: [t.order_id, t.restaurant_id],
      foreignColumns: [orders.id, orders.restaurant_id],
    }),
    foreignKey({
      name: "order_item_menu",
      columns: [t.dish_id, t.restaurant_id],
      foreignColumns: [dishes.id, dishes.restaurant_id],
    }),
    index().on(t.order_id),
    check("line_bounds", sql`unit_price>0 and quantity>0`),
  ],
);
export const events = pgTable(
  "order_status_events",
  {
    id: id(),
    order_id: order(),
    status: status().notNull(),
    created_at: created(),
  },
  (t) => [uniqueIndex().on(t.order_id, t.status)],
);
export const conversations = pgTable(
  "conversations",
  { id: id(), user_id: owner(), state: str(), ...stamps() },
  (t) => [index().on(t.user_id)],
);
export const messages = pgTable(
  "messages",
  {
    id: id(),
    conversation_id: uuid()
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    role: str(),
    content: jsonb().notNull(),
    created_at: created(),
  },
  (t) => [index().on(t.conversation_id, t.created_at)],
);
export const preferences = pgTable("user_preferences", {
  user_id: owner().primaryKey(),
  explicit: jsonb(),
  inferred: jsonb(),
  ...stamps(),
});

export const requestLimits = pgTable(
  "request_limits",
  {
    bucket: text("bucket").primaryKey(),
    hits: integer("hits").notNull(),
    expires: timestamp("expires", { withTimezone: true }).notNull(),
  },
  (table) => [index("request_limits_expiry").on(table.expires)],
);
