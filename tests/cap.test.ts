import { randomBytes } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { describe, expect, test } from "vitest";
import { makeDatabase } from "../src/db/queries";

const describeDatabase = process.env.DATABASE_URL ? describe : describe.skip;
describeDatabase("Postgres cap serialization", () => {
  test("concurrent calls respect both caps; uncertain prior-day reservations stay counted", async () => {
    const sql = neon(process.env.DATABASE_URL!);
    const db = makeDatabase(process.env.DATABASE_URL!);
    let operatorId:string|undefined;
    let houseId:string|undefined;
    try {
      const operators = await sql`INSERT INTO operators(cap_run_usdc,cap_day_usdc) VALUES(30000,40000) RETURNING id`;
      operatorId=String(operators[0].id);
      const houses = await sql`INSERT INTO houses(operator_id,edit_token_hash,town,house_type,threshold_c,lead_hours) VALUES(${operatorId},${randomBytes(32).toString("hex")},'kano','broiler',34,2) RETURNING id`;
      houseId=String(houses[0].id);
      const runs = await sql`INSERT INTO runs(house_id,forecast_date,house_snapshot) SELECT ${houseId},CURRENT_DATE,'{}'::jsonb FROM generate_series(1,2) RETURNING id`;
      const attempts=await Promise.all(Array.from({length:20},(_,i)=>db.store.reserve(String(runs[i%2].id),10000n)));
      const accepted=attempts.filter((id):id is string=>id!==null);
      expect(accepted).toHaveLength(4);
      const totals = await sql`SELECT run_id,SUM(amount_usdc)::int AS total FROM reservations WHERE operator_id=${operatorId} GROUP BY run_id`;
      expect(totals.every(t=>Number(t.total)<=30000)).toBe(true);
      // Old open reservations remain charged; they may represent a payment with an unknown outcome.
      await sql`UPDATE reservations SET budget_date=CURRENT_DATE-2 WHERE operator_id=${operatorId}`;
      expect(await db.store.reserve(String(runs[0].id),1n)).toBeNull();
      await db.store.settle(accepted[0],5000n);
      await db.store.settle(accepted[0],5000n);
      await expect(db.store.settle(accepted[0],6000n)).rejects.toThrow();
      await expect(db.store.settle(accepted[1],10001n)).rejects.toThrow();
      await db.store.release(accepted[1]);
      const reserved = await sql`SELECT SUM(amount_usdc)::int AS total FROM reservations WHERE operator_id=${operatorId} AND state='reserved'`;
      expect(Number(reserved[0].total)).toBe(20000);
      const next=await db.store.reserve(String(runs[1].id),10000n);
      // This run may already hold 30k, so find whichever run has space.
      if(next===null) expect(await db.store.reserve(String(runs[0].id),10000n)).not.toBeNull();
      else expect(next).toBeTypeOf("string");
    } finally {
      if(operatorId) await sql.transaction([
        sql`DELETE FROM reservations WHERE operator_id=${operatorId}`,
        sql`DELETE FROM runs WHERE house_id=${houseId}`,
        sql`DELETE FROM houses WHERE id=${houseId}`,
        sql`DELETE FROM operators WHERE id=${operatorId}`,
      ]);
    }
  },30_000);
});
