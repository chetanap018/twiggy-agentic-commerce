import { randomBytes, createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { and, eq, sql, isNull } from "drizzle-orm";
import {
  snapshot,
  previewResponse,
  positive,
} from "../../../../packages/contracts/index.js";
import { db } from "../../../../packages/db/client.js";
import {
  confirmations as c,
  orders,
  lines,
  events,
  carts,
} from "../../../../packages/db/schema.js";
import { lockCart, validated, invalidate } from "./cart.js";
import { Failure, translateConflict } from "./policies.js";
const digest = (id: string) => createHash("sha256").update(id).digest("hex");
export function previewOrder(user: string) {
  return db.transaction(async (tx) => {
    const data = await validated(tx, await lockCart(tx, user));
    const confirmation_id = randomBytes(32).toString("base64url");
    const { user_id, ...cart } = data;
    const {
      restaurant_id,
      cart_id,
      cart_version,
      profile_version,
      total,
      requires_extra_confirmation,
      estimated_delivery_minutes,
    } = cart;
    const [saved] = await tx
      .insert(c)
      .values({
        user_id,
        restaurant_id,
        cart_id,
        cart_version,
        profile_version,
        total,
        requires_extra_confirmation,
        confirmation_token_digest: digest(confirmation_id),
        order_snapshot: data,
        expires_at: sql`clock_timestamp()+interval '5 minutes'`,
      })
      .returning({ expiry: c.expires_at });
    return previewResponse.parse({
      cart,
      confirmation_id,
      total,
      estimated_delivery_minutes,
      requires_extra_confirmation,
      expires_at: saved.expiry.toISOString(),
      approval_status: "pending",
      next_action: requires_extra_confirmation
        ? "approve_extra"
        : "place_order",
    });
  });
}
export const placeOrder = (user: string, id: string) =>
  authorize(user, id, false);
export const approveExtra = (user: string, id: string) =>
  authorize(user, id, true);
function authorize(user: string, id: string, approval: boolean) {
  return db
    .transaction(async (tx) => {
      const state = await lockCart(tx, user);
      const owner = and(
        eq(c.user_id, user),
        eq(c.confirmation_token_digest, digest(id)),
      );
      const [record] = await tx.select().from(c).where(owner).for("update");
      if (!record) throw new Failure("CONFIRMATION_INVALID", 404);
      if (record.consumed_at) throw new Failure("CONFIRMATION_ALREADY_USED");
      if (record.invalidated_at) throw new Failure("CONFIRMATION_INVALIDATED");
      if (record.profile_version !== state.p.profile_version)
        throw new Failure("PROFILE_CHANGED");
      if (
        record.cart_id !== state.cart?.id ||
        record.cart_version !== state.cart.version
      )
        throw new Failure("CART_CHANGED");
      const data = await validated(tx, state);
      const old = snapshot.safeParse(record.order_snapshot);
      if (
        !old.success ||
        !isDeepStrictEqual(old.data, data) ||
        record.total !== data.total ||
        record.requires_extra_confirmation !== data.requires_extra_confirmation
      )
        throw new Failure(
          record.total !== data.total ? "PRICE_CHANGED" : "CART_CHANGED",
        );
      if (
        approval &&
        (!data.requires_extra_confirmation ||
          record.approval_state !== "pending")
      )
        throw new Failure("INVALID_APPROVAL");
      if (
        !approval &&
        data.requires_extra_confirmation &&
        record.approval_state !== "extra_approved"
      )
        throw new Failure("EXTRA_CONFIRMATION_REQUIRED", 403);
      // Preserve PostgreSQL microseconds through the final conditional write.
      const {
        rows: [{ stamp }],
      } = await tx.execute<{ stamp: string }>(
        sql`select clock_timestamp()::text as stamp`,
      );
      const at = sql`${stamp}::timestamptz`;
      const [used] = await tx
        .update(c)
        .set(
          approval
            ? { approval_state: "extra_approved" }
            : {
                consumed_at: at,
                approval_state: data.requires_extra_confirmation
                  ? "extra_approved"
                  : "approved",
              },
        )
        .where(
          and(
            owner,
            isNull(c.consumed_at),
            isNull(c.invalidated_at),
            sql`${c.expires_at}>${at}`,
          ),
        )
        .returning({ id: c.id });
      if (!used) throw new Failure("CONFIRMATION_EXPIRED");
      if (approval) return { approval_status: "extra_approved" };
      const { restaurant_id, total, estimated_delivery_minutes } = data;
      const [order] = await tx
        .insert(orders)
        .values({
          user_id: user,
          restaurant_id,
          total,
          estimated_delivery_minutes,
          confirmation_id: used.id,
          current_status: "PLACED",
          delivery_address_snapshot: data.delivery,
          placed_at: at,
          step_ms: positive.parse(Number(process.env.ORDER_STEP_MS ?? 15000)),
        })
        .returning({ id: orders.id });
      await tx.insert(lines).values(
        data.items.map(({ dish_id, name, unit_price, quantity }) => ({
          order_id: order.id,
          restaurant_id,
          dish_id,
          name,
          unit_price,
          quantity,
        })),
      );
      await tx
        .insert(events)
        .values({ order_id: order.id, status: "PLACED", created_at: at });
      await tx
        .update(carts)
        .set({ status: "submitted", version: data.cart_version + 1 })
        .where(and(eq(carts.id, data.cart_id), eq(carts.user_id, user)));
      await invalidate(tx, user, data.cart_id);
      return { order_id: order.id, status: "PLACED", total };
    })
    .catch(translateConflict);
}
