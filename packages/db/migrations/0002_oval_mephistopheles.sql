ALTER TABLE "carts" ADD COLUMN "restrictions" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "step_ms" integer DEFAULT 15000 NOT NULL;
--> statement-breakpoint
CREATE TRIGGER immutable_timing BEFORE UPDATE OF estimated_delivery_minutes, step_ms
ON orders FOR EACH ROW EXECUTE FUNCTION reject_snapshot_edit();
