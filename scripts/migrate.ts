// Applies src/db/migrations/*.sql in name order, once each. On an empty database it loads
// schema.sql and records every migration as applied, since the schema already contains them.
// Usage: node --env-file=.env.local --import tsx scripts/migrate.ts
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Pool } from "@neondatabase/serverless";
import { databaseUrl } from "../src/config";

const dir = join(import.meta.dirname, "../src/db");
const files = readdirSync(join(dir, "migrations")).filter(f => f.endsWith(".sql")).sort();
const pool = new Pool({ connectionString: process.env.DATABASE_URL_UNPOOLED ?? databaseUrl() });
const client = await pool.connect();
try {
  await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
  const fresh = (await client.query(`SELECT to_regclass('public.operators') IS NULL AS fresh`)).rows[0].fresh;
  if (fresh) {
    await client.query("BEGIN");
    await client.query(readFileSync(join(dir, "schema.sql"), "utf8"));
    for (const f of files) await client.query(`INSERT INTO schema_migrations(name) VALUES($1)`, [f]);
    await client.query("COMMIT");
    console.log(`Loaded schema.sql; recorded ${files.length} migrations.`);
  } else {
    const done = new Set((await client.query(`SELECT name FROM schema_migrations`)).rows.map(r => r.name));
    for (const f of files.filter(f => !done.has(f))) {
      // Each migration file carries its own BEGIN/COMMIT.
      await client.query(readFileSync(join(dir, "migrations", f), "utf8"));
      await client.query(`INSERT INTO schema_migrations(name) VALUES($1)`, [f]);
      console.log(`Applied ${f}`);
    }
    console.log("Up to date.");
  }
} finally {
  client.release();
  await pool.end();
}
