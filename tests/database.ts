import "dotenv/config";
import { randomUUID } from "node:crypto";
import { readMigrationFiles } from "drizzle-orm/migrator";
import pg from "pg";
import { connection } from "../packages/db/config.js";

export function testTarget(env: NodeJS.ProcessEnv) {
  const url = env.TEST_DATABASE_URL;
  if (!url || env.NODE_ENV !== "test")
    throw Error("Tests require TEST_DATABASE_URL and NODE_ENV=test");
  const target = connection(url);
  if (
    target.database !== "twiggy_test" ||
    target.user !== "twiggy_test" ||
    target.host?.includes("-pooler.")
  )
    throw Error(
      "Use a direct connection to the dedicated twiggy_test role and database.",
    );
  for (const other of [env.DATABASE_URL, env.MIGRATION_DATABASE_URL]) {
    if (other && connection(other).database === target.database)
      throw Error("Test database overlaps application configuration");
  }
  return url;
}

export async function isolatedDatabase() {
  const url = testTarget(process.env);
  // Account, server-reported target and exclusive schema are checked before
  // migrations or fixtures. No search_path fallback to the public schema.
  const schema = "test_" + randomUUID().replaceAll("-", "");
  const admin = new pg.Client({
    ...connection(url),
    options: "-c search_path=pg_catalog",
  });
  let poolToClose: pg.Pool | undefined;
  let created = false;
  try {
    await admin.connect();
    const result = await admin.query(
      "select current_database() as db, current_user as role",
    );
    if (
      result.rows[0].db !== "twiggy_test" ||
      result.rows[0].role !== "twiggy_test"
    )
      throw Error("Unexpected test identity");
    await admin.query("create schema " + schema);
    created = true;
    process.env.DATABASE_URL = url;
    process.env.DB_SSL = "auto";
    process.env.PGOPTIONS = "-c search_path=" + schema;
    const { pool, db } = await import("../packages/db/client.js");
    poolToClose = pool;
    const check = await pool.query("select current_schema() as scope");
    if (check.rows[0].scope !== schema)
      throw Error("Database did not isolate test schema");
    // Drizzle Kit qualifies some references explicitly in generated SQL.
    const migrations = readMigrationFiles({
      migrationsFolder: "packages/db/migrations",
    });
    for (const [index, migration] of migrations.entries()) {
      if (index === 2 && process.env.TEST_UPGRADE === "1") {
        await pool.query(
          "insert into restaurants(id,name,city,cuisine,description,lat,lng,rating,open_hours,is_open,price_band) values('R999','Upgrade','Pune','Test','Test',0,0,4,'Test',true,1)",
        );
        await pool.query(
          "with u as (insert into users(account_type) values('eval') returning id) insert into carts(user_id,restaurant_id) select id,'R999' from u",
        );
      }
      await db.transaction(async (tx) => {
        for (const statement of migration.sql) {
          await tx.execute(
            statement.replaceAll('"public".', '"' + schema + '".'),
          );
        }
      });
      if (index === 2 && process.env.TEST_UPGRADE === "1") {
        const result = await pool.query(
          "select id from carts where restaurant_id='R999' and restrictions='{}' and status='active'",
        );
        if (result.rowCount !== 1) throw Error("Upgrade failed");
        await pool.query(
          "with old as (delete from carts where restaurant_id='R999' returning user_id) delete from users where id in (select user_id from old)",
        );
        await pool.query("delete from restaurants where id='R999'");
      }
    }
    return {
      pool,
      db,
      close: cleanup,
    };
  } catch {
    await cleanup();
    throw Error(
      "Test schema initialization failed. Check direct connection, permissions and migrations.",
    );
  }
  async function cleanup() {
    try {
      await poolToClose?.end();
      if (created) await admin.query("drop schema " + schema + " cascade");
    } finally {
      await admin.end();
    }
  }
}
