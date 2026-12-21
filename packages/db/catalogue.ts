import { eq, getTableColumns } from "drizzle-orm";
import { db } from "./client.js";
import { restaurants, dishes } from "./schema.js";
export function catalogue() {
  // Explicit projection keeps descriptions and future private columns out.
  const {
    id,
    name,
    city,
    cuisine,
    lat,
    lng,
    rating,
    is_open,
    open_hours,
    price_band,
  } = getTableColumns(restaurants);
  return db
    .select({
      restaurant: {
        id,
        name,
        city,
        cuisine,
        lat,
        lng,
        rating,
        is_open,
        open_hours,
        price_band,
      },
      dish: {
        id: dishes.id,
        restaurant_id: dishes.restaurant_id,
        name: dishes.name,
        veg_type: dishes.veg_type,
        jain_friendly: dishes.jain_friendly,
        spice_level: dishes.spice_level,
        allergens: dishes.allergens,
        price: dishes.price,
        prep_minutes: dishes.prep_minutes,
        rating: dishes.rating,
      },
    })
    .from(restaurants)
    .innerJoin(dishes, eq(id, dishes.restaurant_id))
    .orderBy(id, dishes.id);
}
