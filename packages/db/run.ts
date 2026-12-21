import "dotenv/config";
import { maintenanceUrl } from "./config.js";
import { migrate } from "drizzle-orm/node-postgres/migrator";
const action = process.argv[2];
if (action !== "seed" && action !== "migrate")
  throw Error("Expected migrate or seed");
process.env.DATABASE_URL = maintenanceUrl(process.env);
const { pool, db } = await import("./client.js");
try {
  if (action === "seed") {
    const { seed } = await import("./seed.js");
    await seed();
  } else await migrate(db, { migrationsFolder: "packages/db/migrations" });
} catch {
  console.error(
    "Database operation failed. Check direct connection, TLS, permissions, migrations and data:validate.",
  );
  process.exitCode = 1;
} finally {
  await pool.end();
}
