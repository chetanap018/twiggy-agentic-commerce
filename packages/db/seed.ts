import { sql, getTableColumns } from "drizzle-orm";
import { restaurants, dishes } from "./schema.js";
import { dataset } from "./data.js";
import { db } from "./client.js";
function excluded(table: typeof restaurants | typeof dishes) {
  return Object.fromEntries(
    Object.keys(getTableColumns(table))
      .filter((k) => k !== "id")
      .map((k) => [k, sql`excluded.${sql.identifier(k)}`]),
  );
}
export async function seed(data = dataset()) {
  await db.transaction(async (tx) => {
    await tx
      .insert(restaurants)
      .values([...data.restaurants].sort((a, b) => a.id.localeCompare(b.id)))
      .onConflictDoUpdate({
        target: restaurants.id,
        set: excluded(restaurants),
      });
    await tx
      .insert(dishes)
      .values([...data.dishes].sort((a, b) => a.id.localeCompare(b.id)))
      .onConflictDoUpdate({ target: dishes.id, set: excluded(dishes) });
  });
}
