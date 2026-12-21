-- Populate existing rows before enforcing NOT NULL. Inconsistent ownership aborts the transaction.
ALTER TABLE "order_confirmations" ADD COLUMN "restaurant_id" text;--> statement-breakpoint
UPDATE "order_confirmations" AS child SET restaurant_id=parent.restaurant_id FROM carts AS parent WHERE parent.id=child.cart_id;--> statement-breakpoint
ALTER TABLE "order_confirmations" ALTER COLUMN restaurant_id SET NOT NULL;--> statement-breakpoint
ALTER TABLE "cart_items" ADD COLUMN "restaurant_id" text;--> statement-breakpoint
UPDATE "cart_items" AS child SET restaurant_id=parent.restaurant_id FROM carts AS parent WHERE parent.id=child.cart_id;--> statement-breakpoint
ALTER TABLE "cart_items" ALTER COLUMN restaurant_id SET NOT NULL;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "restaurant_id" text;--> statement-breakpoint
UPDATE "order_items" AS child SET restaurant_id=parent.restaurant_id FROM orders AS parent WHERE parent.id=child.order_id;--> statement-breakpoint
ALTER TABLE "order_items" ALTER COLUMN restaurant_id SET NOT NULL;--> statement-breakpoint
-- Composite foreign keys require their unique targets first.
ALTER TABLE "carts" ADD CONSTRAINT "cart_at_restaurant" UNIQUE("id","restaurant_id");--> statement-breakpoint
ALTER TABLE "carts" ADD CONSTRAINT "owned_cart" UNIQUE("id","user_id","restaurant_id");--> statement-breakpoint
ALTER TABLE "order_confirmations" ADD CONSTRAINT "owned_preview" UNIQUE("id","user_id","restaurant_id","total");--> statement-breakpoint
ALTER TABLE "dishes" ADD CONSTRAINT "dish_at_restaurant" UNIQUE("id","restaurant_id");--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "order_at_restaurant" UNIQUE("id","restaurant_id");--> statement-breakpoint
ALTER TABLE "order_confirmations" ADD CONSTRAINT "preview_cart_owner" FOREIGN KEY ("cart_id","user_id","restaurant_id") REFERENCES "public"."carts"("id","user_id","restaurant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_item_owner" FOREIGN KEY ("cart_id","restaurant_id") REFERENCES "public"."carts"("id","restaurant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_item_menu" FOREIGN KEY ("dish_id","restaurant_id") REFERENCES "public"."dishes"("id","restaurant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_item_owner" FOREIGN KEY ("order_id","restaurant_id") REFERENCES "public"."orders"("id","restaurant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_item_menu" FOREIGN KEY ("dish_id","restaurant_id") REFERENCES "public"."dishes"("id","restaurant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "order_preview_owner" FOREIGN KEY ("confirmation_id","user_id","restaurant_id","total") REFERENCES "public"."order_confirmations"("id","user_id","restaurant_id","total") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "orders_current_status_placed_at_index" ON "orders" USING btree ("current_status","placed_at");--> statement-breakpoint
ALTER TABLE "order_confirmations" ADD CONSTRAINT "preview_versions" CHECK (cart_version>0 and profile_version>0 and expires_at>=created_at and (consumed_at is null or (invalidated_at is null and consumed_at>=created_at and consumed_at<expires_at)));--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "terminal_dates" CHECK ((cancelled_at is null or cancelled_at>=placed_at) and (delivered_at is null or delivered_at>=placed_at) and (cancelled_at is null or delivered_at is null));
--> statement-breakpoint
-- These triggers protect historical facts even from writes outside Drizzle.
CREATE FUNCTION reject_snapshot_edit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Immutable order snapshot' USING ERRCODE = '23514';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER immutable_lines BEFORE UPDATE OR DELETE ON order_items
FOR EACH ROW EXECUTE FUNCTION reject_snapshot_edit();
--> statement-breakpoint
CREATE TRIGGER immutable_order BEFORE UPDATE OF
  user_id, restaurant_id, confirmation_id, total, delivery_address_snapshot, placed_at
ON orders FOR EACH ROW EXECUTE FUNCTION reject_snapshot_edit();
--> statement-breakpoint
CREATE TRIGGER immutable_preview BEFORE UPDATE OF
  user_id, restaurant_id, cart_id, confirmation_token_digest, order_snapshot,
  cart_version, profile_version, total, requires_extra_confirmation, expires_at
ON order_confirmations FOR EACH ROW EXECUTE FUNCTION reject_snapshot_edit();
