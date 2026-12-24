import type { Call } from "./session.js";

// Use purchase counts rather than quantities so one large order doesn't dominate.
export async function preferences(call: Call) {
  const history = (await call("recent_orders", {})).items.filter(
    (o) => o.status !== "CANCELLED",
  );
  const counts = new Map<string, number>();
  for (const o of history)
    for (const item of o.items)
      counts.set(item.dish_id, (counts.get(item.dish_id) ?? 0) + 1);
  return {
    frequent: [...counts]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([dish_id, orders]) => ({ dish_id, orders })),
    purchases: history.map(
      ({ restaurant_name, restaurant_id, items, status, total }) => ({
        restaurant_name,
        restaurant_id,
        status,
        total,
        items: items.map(({ dish_id, name, quantity }) => ({
          dish_id,
          name,
          quantity,
        })),
      }),
    ),
  };
}
