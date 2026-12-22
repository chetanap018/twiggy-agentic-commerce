import { eq, and, desc, asc, sql } from "drizzle-orm";
import {
  snapshot,
  tracking,
  cancellation,
} from "../../../../packages/contracts/index.js";
import { db } from "../../../../packages/db/client.js";
import {
  orders as o,
  events as e,
  confirmations as c,
} from "../../../../packages/db/schema.js";
import { Failure, due, cancellable, phases } from "./policies.js";
export async function trackOrder(
  user: string,
  id: string,
  cancel = false,
  clock?: Date,
) {
  const result = await db.transaction(async (tx) => {
    const scope = and(eq(o.user_id, user), eq(o.id, id));
    const [row] = await tx
      .select({
        order: o,
        data: c.order_snapshot,
        placed: sql<string>`${o.placed_at}::text`,
      })
      .from(o)
      .innerJoin(c, eq(o.confirmation_id, c.id))
      .where(scope)
      .for("update", { of: o });
    if (!row) throw new Failure("ORDER_NOT_FOUND", 404);
    const { order } = row;
    // Use the same decision instant for reconciliation and cancellation.
    // Keep PostgreSQL precision even for sub-millisecond placement times.
    const instant = clock
      ? clock.toISOString()
      : (await tx.execute<{ t: string }>(sql`select clock_timestamp()::text t`))
          .rows[0].t;
    const at = sql`greatest(${instant}::timestamptz, ${o.placed_at})`;
    const [timing] = await tx
      .select({
        elapsed: sql<number>`floor(extract(epoch from (${at}-${o.placed_at}))*1000)::float8`,
      })
      .from(o)
      .where(scope);
    const steps = due(order.current_status, timing.elapsed, order.step_ms);
    let status = order.current_status;
    for (const next of steps) {
      const time = sql`${row.placed}::timestamptz + ${phases.indexOf(next) * order.step_ms} * interval '1 millisecond'`;
      await tx
        .insert(e)
        .values({ order_id: id, status: next, created_at: time });
      await tx
        .update(o)
        .set({
          current_status: next,
          delivered_at: next === "DELIVERED" ? time : null,
        })
        .where(scope);
      status = next;
    }
    if (cancel) {
      if (!cancellable(status)) return null;
      status = "CANCELLED";

      const [updated] = await tx
        .update(o)
        .set({ current_status: status, cancelled_at: at })
        .where(scope)
        .returning({ stamp: sql<string>`cancelled_at::text` });
      await tx.insert(e).values({
        order_id: id,
        status,
        created_at: sql`${updated.stamp}::timestamptz`,
      });
    }
    const history = await tx
      .select({ status: e.status, created_at: e.created_at })
      .from(e)
      .where(eq(e.order_id, id))
      .orderBy(asc(e.created_at), sql`${e.status} asc`);
    const { restaurant_name, items } = snapshot.parse(row.data);
    return (cancel ? cancellation : tracking).parse({
      order_id: id,
      restaurant_id: order.restaurant_id,
      restaurant_name,
      items,
      total: order.total,
      status,
      estimated_delivery_minutes: order.estimated_delivery_minutes,
      placed_at: order.placed_at.toISOString(),
      history: history.map((h) => ({
        ...h,
        created_at: h.created_at.toISOString(),
      })),
      cancellable: cancellable(status),
      progress_percent: Math.max(0, phases.findIndex((s) => s === status) * 25),
    });
  });
  if (!result) throw new Failure("ORDER_NOT_CANCELLABLE");
  return result;
}
export const cancelOrder = (user: string, id: string) =>
  trackOrder(user, id, true);
export async function listOrders(
  user: string,
  { page, limit }: { page: number; limit: number },
) {
  const ids = await db
    .select({ id: o.id })
    .from(o)
    .where(eq(o.user_id, user))
    .orderBy(desc(o.placed_at), desc(o.id))
    .limit(limit)
    .offset((page - 1) * limit);
  const items = [];
  for (const { id } of ids) items.push(await trackOrder(user, id));
  return { page, limit, items };
}
