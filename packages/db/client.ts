import { attachDatabasePool } from "@vercel/functions";
import "dotenv/config";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { z } from "zod";
import { connection } from "./config.js";
export const pool = new pg.Pool({
  ...connection(process.env.DATABASE_URL, process.env.DB_SSL),
  idleTimeoutMillis: 5000,
  connectionTimeoutMillis: 10000,
  allowExitOnIdle: true,
  max: z.coerce
    .number()
    .int()
    .min(1)
    .max(30)
    .parse(process.env.DB_POOL_MAX ?? 5),
});
if (process.env.VERCEL === "1") attachDatabasePool(pool);
pool.on("error", () =>
  console.error(JSON.stringify({ error: "DB_CONNECTION" })),
);
export const db = drizzle(pool);
