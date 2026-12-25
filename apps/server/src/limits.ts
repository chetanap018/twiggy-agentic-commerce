import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { ipKeyGenerator, rateLimit, type Options } from "express-rate-limit";
import { pool } from "../../../packages/db/client.js";

export function limiter(
  scope: string,
  options: Partial<Options> & { windowMs: number },
) {
  if (process.env.VERCEL !== "1") return rateLimit(options);
  const bucket = (key: string) =>
    scope + "-" + createHash("sha256").update(key).digest("hex");
  return rateLimit({
    keyGenerator(req) {
      const address =
        req.get("x-twiggy-secret") === process.env.PROXY_SECRET &&
        process.env.PROXY_SECRET
          ? req.get("x-twiggy-ip")
          : req.get("x-vercel-forwarded-for");
      return address && isIP(address) ? ipKeyGenerator(address) : "unknown";
    },
    ...options,
    store: {
      async increment(key) {
        const {
          rows: [row],
        } = await pool.query<{ hits: number; expires: Date }>(
          `
 INSERT INTO request_limits AS r VALUES ($1,1,now()+$2*interval '1 millisecond')
 ON CONFLICT(bucket) DO UPDATE SET
 hits=CASE WHEN r.expires<=now() THEN 1 ELSE r.hits+1 END,
 expires=CASE WHEN r.expires<=now() THEN excluded.expires ELSE r.expires END
 RETURNING hits,expires`,
          [bucket(key), options.windowMs],
        );
        if (Math.random() < 0.01)
          await pool.query(
            "DELETE FROM request_limits WHERE bucket IN (SELECT bucket FROM request_limits WHERE expires<=now() LIMIT 500) AND expires<=now()",
          );
        return { totalHits: row.hits, resetTime: row.expires };
      },
      async decrement(key) {
        await pool.query(
          "UPDATE request_limits SET hits=greatest(0,hits-1) WHERE bucket=$1",
          [bucket(key)],
        );
      },
      async resetKey(key) {
        await pool.query("DELETE FROM request_limits WHERE bucket=$1", [
          bucket(key),
        ]);
      },
    },
  });
}
