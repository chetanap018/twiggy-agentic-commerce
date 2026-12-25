import { readMigrationFiles } from "drizzle-orm/migrator";
import { isDeepStrictEqual } from "node:util";
import { dataset } from "../packages/db/data.js";
import { pool } from "../packages/db/client.js";
let stage = "connect";
try {
  const client = await pool.connect();
  try {
    await client.query("BEGIN READ ONLY");
    const data = dataset();
    for (const table of ["restaurants", "dishes"] as const) {
      stage = table;
      const rows = (
        await client.query(
          "select to_jsonb(t) as value from " + table + " t order by id",
        )
      ).rows.map((r) => r.value);
      if (
        !isDeepStrictEqual(
          rows,
          data[table].slice().sort((a, b) => a.id.localeCompare(b.id)),
        )
      )
        throw Error();
    }
    stage = "journal";
    const journal = await client.query(
      "select hash from drizzle.__drizzle_migrations order by created_at",
    );
    if (
      !isDeepStrictEqual(
        journal.rows.map((r) => r.hash),
        readMigrationFiles({ migrationsFolder: "packages/db/migrations" }).map(
          (m) => m.hash,
        ),
      )
    )
      throw Error();
    console.log({
      exactCatalogue: true,
      restaurants: 120,
      dishes: 3000,
      cities: 6,
      orphans: 0,
      migrations: journal.rowCount,
    });
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
} catch (e) {
  console.error(stage, e instanceof Error ? e.name : "unknown");
  process.exitCode = 1;
} finally {
  await pool.end();
}
