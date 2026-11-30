import { randomBytes } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { describe, expect, test } from "vitest";
import { makeDatabase, tokenHash } from "../src/db/queries";
import { runHouse } from "../src/core/run";
import sky from "./fixtures/live/zk-sky-native.json";
import timer from "./fixtures/live/7timer-native.json";
import type { AskResult } from "../src/telegraph/client";
const describeDatabase=process.env.DATABASE_URL?describe:describe.skip;
describeDatabase("persisted runner",()=>{
 test("authorized house produces an auditable card with two stored receipts",async()=>{
  const sql=neon(process.env.DATABASE_URL!); const db=makeDatabase(process.env.DATABASE_URL!);
  let operatorId:string|undefined;let houseId:string|undefined;
  try {
   operatorId=String((await sql`INSERT INTO operators(cap_run_usdc,cap_day_usdc) VALUES(20000,40000) RETURNING id`)[0].id);
   const token=randomBytes(24).toString("hex");
   houseId=String((await sql`INSERT INTO houses(operator_id,edit_token_hash,town,house_type,threshold_c,lead_hours) VALUES(${operatorId},${tokenHash(token)},'kano','broiler',34,2) RETURNING id`)[0].id);
   await sql`INSERT INTO tasks(house_id,label,deadline_local,position) VALUES(${houseId},'Prepare water','08:00',0)`;
   expect(await db.houseForToken(houseId,"wrong")).toBeNull();
   const house=(await db.houseForToken(houseId,token))!;
   const result=await runHouse(house,{store:db.store,maxPerCall:10000n,now:()=>new Date('2026-11-18T13:15:00Z'),miners:async()=>[
    {id:'73156',slug:'zk-sky-forecast2',family:'ecmwf',score:.8,price:10000n},
    {id:'35006',slug:'wxf-7timer',family:'gfs',score:.9,price:10000n},
   ],buy:async m=>structuredClone(m.family==='ecmwf'?sky:timer) as AskResult});
   expect(result.result).toBe('heat_job');
   const detail=await db.runDetails(result.runId,houseId);
   expect(detail?.status).toBe('complete');expect(detail?.cost_usdc).toBe('20000');
   expect(detail?.purchases).toHaveLength(2);
   expect(detail?.reservations.every(r=>r.state==='settled')).toBe(true);
   const card=await db.cardForToken(result.cardToken!);
   expect(card?.town).toBe('kano');expect(card?.tasks[0].deadlineLocal).toBe('08:00');
   expect(JSON.stringify(card)).not.toContain(tokenHash(token));
  } finally {
   if(operatorId) await sql.transaction([
    sql`DELETE FROM cards WHERE run_id IN (SELECT id FROM runs WHERE house_id=${houseId})`,
    sql`DELETE FROM purchases WHERE run_id IN (SELECT id FROM runs WHERE house_id=${houseId})`,
    sql`DELETE FROM reservations WHERE operator_id=${operatorId}`,
    sql`DELETE FROM runs WHERE house_id=${houseId}`,
    sql`DELETE FROM tasks WHERE house_id=${houseId}`,
    sql`DELETE FROM houses WHERE id=${houseId}`,
    sql`DELETE FROM operators WHERE id=${operatorId}`,
   ]);
  }
 },30_000);
});
