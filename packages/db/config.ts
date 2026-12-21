import type { PoolConfig } from "pg";
import { z } from "zod";

// Parse once. Passing a connectionString as well as ssl to pg would let URL
// options override TLS and even the database selected by the test guard.
export function connection(
  raw: string | undefined,
  sslMode = "auto",
): PoolConfig {
  try {
    if (!raw) throw Error();
    const url = new URL(raw);
    const database = decodeURIComponent(url.pathname.slice(1));
    const user = decodeURIComponent(url.username);
    const host = url.hostname.replace(/^\[|\]$/g, "");
    const local = ["localhost", "127.0.0.1", "::1"].includes(host);
    if (
      !["postgres:", "postgresql:"].includes(url.protocol) ||
      !host ||
      !database ||
      !user ||
      !url.password ||
      url.hash ||
      database.includes("/")
    )
      throw Error();
    const params = url.searchParams;
    for (const key of params.keys()) {
      if (
        !["sslmode", "channel_binding", "application_name"].includes(key) ||
        params.getAll(key).length !== 1
      )
        throw Error();
    }
    const mode = params.get("sslmode");
    if (
      mode !== null &&
      !["require", "verify-full", "verify-ca", "disable"].includes(mode)
    )
      throw Error();
    if (!["auto", "require", "disable"].includes(sslMode)) throw Error();
    const tls =
      sslMode === "require" ||
      (sslMode === "auto" && (mode ? mode !== "disable" : !local));
    if (!tls && (!local || (mode && mode !== "disable"))) throw Error();
    const binding = params.get("channel_binding");
    if (binding && (!["require", "prefer"].includes(binding) || !tls))
      throw Error();
    return {
      host,
      port: z.coerce
        .number()
        .int()
        .min(1)
        .max(65535)
        .parse(url.port || 5432),
      database,
      user,
      password: decodeURIComponent(url.password),
      ssl: tls ? { rejectUnauthorized: true } : false,
      enableChannelBinding: tls,
      application_name: params.get("application_name") ?? "twiggy",
      connectionTimeoutMillis: 10000,
      idleTimeoutMillis: 30000,
    };
  } catch {
    throw new Error(
      "Invalid PostgreSQL configuration. Check DATABASE_URL, MIGRATION_DATABASE_URL or TEST_DATABASE_URL and DB_SSL in .env. Remote hosts require verified TLS.",
    );
  }
}

// A stale direct URL must not silently seed another branch after switching
// DATABASE_URL. Neon identifies the pooled endpoint with a -pooler suffix.
export function maintenanceUrl(env: NodeJS.ProcessEnv) {
  const app = connection(env.DATABASE_URL, env.DB_SSL);
  const direct = env.MIGRATION_DATABASE_URL || env.DATABASE_URL;
  const target = connection(direct, env.DB_SSL);
  if (
    target.host?.includes("-pooler.") ||
    target.database !== app.database ||
    target.host !== app.host?.replace("-pooler.", ".") ||
    target.database === "twiggy_test"
  ) {
    throw Error(
      "Use a direct MIGRATION_DATABASE_URL for the same application database and branch. Test databases are reserved for the test runner.",
    );
  }
  return direct;
}
