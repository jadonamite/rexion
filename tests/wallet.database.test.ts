import { randomBytes } from "node:crypto";
import { Pool } from "@neondatabase/serverless";
import { describe, expect, test } from "vitest";
import { clientHash } from "../src/db/queries";

const describeDatabase = process.env.DATABASE_URL ? describe : describe.skip;
// Everything runs inside one transaction that is rolled back, so the shared budget row is never left changed.
describeDatabase("shared wallet protection", () => {
  test("the wallet-wide daily budget binds across separate operators", async () => {
    const pool = new Pool({ connectionString: process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL });
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      const runs: string[] = [];
      for (let i = 0; i < 3; i++) {
        const op = (await c.query(`INSERT INTO operators(cap_run_usdc,cap_day_usdc) VALUES(20000,20000) RETURNING id`)).rows[0].id;
        const house = (await c.query(`INSERT INTO houses(operator_id,edit_token_hash,town,house_type,threshold_c,lead_hours) VALUES($1,$2,'kano','open_sided',34,2) RETURNING id`, [op, randomBytes(32).toString("hex")])).rows[0].id;
        runs.push((await c.query(`INSERT INTO runs(house_id,forecast_date,house_snapshot) VALUES($1,CURRENT_DATE,'{}') RETURNING id`, [house])).rows[0].id);
      }
      await c.query(`SELECT 1 FROM wallet_budget WHERE id FOR UPDATE`);
      const used = (await c.query(`SELECT COALESCE(SUM(CASE WHEN state='settled' THEN actual_usdc ELSE amount_usdc END),0)::bigint AS used FROM reservations WHERE state='reserved' OR (state='settled' AND budget_date=(now() AT TIME ZONE 'Africa/Lagos')::date)`)).rows[0].used;
      // Room for two calls in the whole wallet, while each operator alone could afford two.
      await c.query(`UPDATE wallet_budget SET cap_day_usdc=$1`, [BigInt(used) + 20000n]);
      const reserve = async (run: string) => (await c.query(`SELECT reserve_spend($1,10000) AS id`, [run])).rows[0].id;
      expect(await reserve(runs[0])).not.toBeNull();
      expect(await reserve(runs[1])).not.toBeNull();
      expect(await reserve(runs[2])).toBeNull();
      expect(await reserve(runs[0])).toBeNull();
    } finally {
      await c.query("ROLLBACK");
      c.release();
      await pool.end();
    }
  }, 30_000);

  test("anonymous house creation is throttled per client and overall", async () => {
    const pool = new Pool({ connectionString: process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL });
    const c = await pool.connect();
    const record = (client: string, perClient: number, global: number) => c.query(`SELECT record_house_creation($1,$2,$3)`, [client, perClient, global]);
    try {
      await c.query("BEGIN");
      const a = clientHash("x".repeat(32), "198.51.100.7"), b = clientHash("x".repeat(32), "203.0.113.9");
      expect(a).toMatch(/^[a-f0-9]{64}$/);
      expect(a).not.toContain("198.51");
      const before = Number((await c.query(`SELECT COUNT(*) FROM house_creations WHERE created_at >= now()-interval '24 hours'`)).rows[0].count);
      await record(a, 2, before + 3);
      await record(a, 2, before + 3);
      await c.query("SAVEPOINT s1");
      await expect(record(a, 2, before + 3)).rejects.toThrow(/house_creation_throttled/);
      await c.query("ROLLBACK TO SAVEPOINT s1");
      await record(b, 2, before + 3);
      await c.query("SAVEPOINT s2");
      await expect(record(b, 2, before + 3)).rejects.toThrow(/house_creation_throttled/);
      await c.query("ROLLBACK TO SAVEPOINT s2");
    } finally {
      await c.query("ROLLBACK");
      c.release();
      await pool.end();
    }
  }, 30_000);
});
