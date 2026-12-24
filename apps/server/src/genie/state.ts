import { z } from "zod";
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  hkdfSync,
  randomUUID,
} from "node:crypto";
import { pool } from "../../../../packages/db/client.js";
import {
  previewResponse,
  dishId,
} from "../../../../packages/contracts/index.js";
import { filters, input, output } from "../mcp/contracts.js";

const safeText = z
  .string()
  .trim()
  .refine(
    (v) =>
      !/(?:^|[^\w-])[\w-]{43}(?:$|[^\w-])|Bearer\s+|\bsid=|AIza[\w-]{35}/i.test(
        v,
      ),
  );
export const action = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("chat"), text: safeText.min(1).max(1500) }),
  z.strictObject({ kind: z.enum(["confirm", "extra"]), handle: z.uuid() }),
  z.strictObject({ kind: z.literal("preview") }),
  z.strictObject({
    kind: z.literal("add"),
    ...input.add_to_cart.pick({ dish_id: true, quantity: true }).shape,
  }),
  z.strictObject({
    kind: z.literal("set"),
    ...input.update_cart_item.pick({ dish_id: true, quantity: true }).shape,
  }),
  z.strictObject({ kind: z.literal("remove"), dish_id: dishId }),
  z.strictObject({ kind: z.literal("cancel"), order_id: z.uuid() }),
  z.strictObject({ kind: z.literal("browse"), query: safeText.max(100) }),
]);
export type Action = z.output<typeof action>;
const option = output.get_menu.shape.items.element.extend({
  restaurant_id: z.string(),
  restaurant: z.string(),
});
export type Option = z.infer<typeof option>;
const pending = z.object({
  handle: z.uuid(),
  sealed: z.string(),
  stage: z.enum(["confirm", "extra"]),
  preview: previewResponse.omit({ confirmation_id: true }),
});
const state = z.object({
  title: z.string().default("New conversation"),
  rules: filters.default({}),
  exact_total: z.int().positive().optional(),
  exact_price: z.int().positive().optional(),
  options: option.array().max(50).default([]),
  pending: pending.optional(),
  order: z.uuid().optional(),
  busy: z.number().optional(),
  lease: z.uuid().optional(),
});
export type State = z.infer<typeof state>;
export const message = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.object({
    text: z.string(),
    options: z.array(option).optional(),
    order: z.uuid().optional(),
    traces: z.array(z.unknown()).optional(),
  }),
});
export type Message = z.infer<typeof message>;
export type Emit = (type: string, data: unknown) => void;
export function publicState(s: State) {
  const p = s.pending;
  return {
    title: s.title,
    rules: s.rules,
    exact_total: s.exact_total,
    exact_price: s.exact_price,
    order: s.order,
    pending: p && { handle: p.handle, stage: p.stage, preview: p.preview },
  };
}
function key(sid: string, id: string) {
  return Buffer.from(hkdfSync("sha256", sid, id, "twiggy/checkout/v1", 32));
}
export function seal(sid: string, id: string, value: string) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key(sid, id), iv);
  return Buffer.concat([
    iv,
    cipher.update(value),
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString("base64url");
}
export function open(sid: string, id: string, value: string) {
  const buf = Buffer.from(value, "base64url"),
    cipher = createDecipheriv("aes-256-gcm", key(sid, id), buf.subarray(0, 12));
  cipher.setAuthTag(buf.subarray(-16));
  return Buffer.concat([
    cipher.update(buf.subarray(12, -16)),
    cipher.final(),
  ]).toString();
}
export async function load(owner: string, id: string) {
  const {
    rows: [row],
  } = await pool.query(
    "select state from conversations where user_id=$1 and id=$2",
    [owner, id],
  );
  if (!row) return;
  const s = state.parse(JSON.parse(row.state));
  const { rows } = await pool.query(
    "select role,content from messages where conversation_id=$1 order by created_at desc,id desc limit 60",
    [id],
  );
  return {
    s,
    history: message.array().parse(rows.reverse()),
    original: String(row.state),
  };
}
// Compare-and-swap the serialized state. An expired lease allows crash recovery.
export async function claim(
  owner: string,
  id: string,
  original: string,
  s: State,
) {
  if (s.busy && s.busy > Date.now()) return;
  const lease = JSON.stringify({
    ...s,
    pending: undefined,
    busy: Date.now() + 150000,
    lease: randomUUID(),
  });
  const r = await pool.query(
    "update conversations set state=$1,updated_at=now() where user_id=$2 and id=$3 and state=$4",
    [lease, owner, id, original],
  );
  if (r.rowCount) return lease;
}
export async function save(
  owner: string,
  id: string,
  lease: string,
  s: State,
  user: string,
  answer: Message["content"],
  metrics: object,
) {
  const result = await pool.query(
    `with saved as (
 update conversations set state=$1,updated_at=now() where user_id=$2 and id=$3 and state=$4 returning id
 ) insert into messages(conversation_id,role,content,created_at)
 select id,'user',$5::jsonb,now() from saved union all
 select id,'assistant',$6::jsonb,now()+interval '1 microsecond' from saved`,
    [
      JSON.stringify({ ...s, lease: randomUUID(), busy: undefined }),
      owner,
      id,
      lease,
      { text: user },
      { ...answer, metrics },
    ],
  );
  if (!result.rowCount) throw Error("Lease lost");
}
