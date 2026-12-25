import { once } from "node:events";
import { pool } from "../../../packages/db/client.js";
import { app } from "./app.js";

let stage =
  "PostgreSQL unavailable. Check database service, DATABASE_URL, TLS and pnpm db:migrate.";
try {
  await pool.query(
    "select 1 from user_profiles, dishes, carts, orders, conversations, messages limit 0",
  );
  stage = "HTTP listener unavailable. Check PORT and any existing server.";
  const server = app.listen(
    Number(process.env.PORT ?? 4000),
    process.env.BIND_HOST ?? "127.0.0.1",
  );
  await once(server, "listening");
  let closing = false;
  function shutdown() {
    if (closing) return;
    closing = true;
    server.close(() => void pool.end());
    setTimeout(() => server.closeAllConnections(), 10000).unref();
  }
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
} catch {
  console.error(JSON.stringify({ error: "STARTUP_FAILED", message: stage }));
  await pool.end();
  process.exitCode = 1;
}
