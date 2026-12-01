import { randomBytes, randomUUID } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { describe, expect, test, vi } from "vitest";
import { makeDatabase, tokenHash } from "../src/db/queries";
vi.mock("node:crypto",async importOriginal=>{
 const actual=await importOriginal<typeof import("node:crypto")>();
 return {...actual,randomUUID:vi.fn(actual.randomUUID)};
});
const describeDatabase=process.env.DATABASE_URL?describe:describe.skip;
const settings={town:"kano",houseType:"open_sided",thresholdC:34,marginC:3,leadHours:4,capRunUsdc:"20000",capDayUsdc:"40000",confirmed:true,tasks:[{label:"Water",deadlineLocal:"08:00"},{label:"Fans",deadlineLocal:"09:00"}]};
describeDatabase("house creation and editing",()=>{
 test("capability authorization, atomic edits and budget conflicts",async()=>{
  const sql=neon(process.env.DATABASE_URL!); const db=makeDatabase(process.env.DATABASE_URL!);
  let houseId:string|undefined;let owner:string|undefined;
  try {
   const created=await db.createHouse(settings,randomBytes(32).toString("hex"));houseId=created.id;
   expect(created.editToken).toMatch(/^[a-f0-9]{48}$/);
   const stored=await sql`SELECT edit_token_hash,operator_id FROM houses WHERE id=${houseId}`;
   owner=String(stored[0].operator_id);
   expect(stored[0].edit_token_hash).toBe(tokenHash(created.editToken));
   expect(stored[0].edit_token_hash).not.toBe(created.editToken);
   expect(await db.houseSettingsForToken(houseId,"a".repeat(48))).toBeNull();
   expect(await db.updateHouse(houseId,"a".repeat(48),{...settings,town:"lagos"})).toBe(false);
   expect(await db.updateHouse(houseId,created.editToken,{...settings,town:"lagos",tasks:[{label:"Custom task",deadlineLocal:"10:00"},{label:"My cooling check",deadlineLocal:"11:00",templateId:"misting",equipmentConfirmed:true}]})).toBe(true);
   const updated=(await db.houseSettingsForToken(houseId,created.editToken))!;
   expect(updated.town).toBe("lagos");expect(updated.tasks[0].label).toBe("Custom task");
   expect(updated.tasks[1].metadata).toMatchObject({origin:"farmer_edited",templateId:"misting",equipmentConfirmed:true});
   expect(updated.tasks[1].metadata.condition).toMatch(/humidity and airflow/);
   const run=String((await sql`INSERT INTO runs(house_id,forecast_date,house_snapshot) VALUES(${houseId},CURRENT_DATE,'{}'::jsonb) RETURNING id`)[0].id);
   const reservation=await db.store.reserve(run,10000n);expect(reservation).not.toBeNull();
   const cardToken="c".repeat(48);
   const snap=(await db.houseForToken(houseId,created.editToken))!;
   await sql`UPDATE runs SET house_snapshot=${JSON.stringify(snap)}::jsonb WHERE id=${run}`;
   await sql`INSERT INTO cards(token,run_id) VALUES(${cardToken},${run})`;
   const card=await db.cardForToken(cardToken);
   expect(card?.tasks[1].metadata?.origin).toBe("farmer_edited");
   expect(card?.tasks[1].metadata?.condition).toMatch(/humidity and airflow/);
   expect(card?.tasks[1].metadata?.sources[1].url).toMatch(/aviagen/);
   await expect(db.updateHouse(houseId,created.editToken,{...settings,town:"abuja",capRunUsdc:"5000",capDayUsdc:"5000"})).rejects.toThrow(/current spending/);
   const unchanged=(await db.houseSettingsForToken(houseId,created.editToken))!;
   expect(unchanged.town).toBe("lagos");expect(unchanged.capDayUsdc).toBe("40000");expect(unchanged.tasks[0].label).toBe("Custom task");
   await db.store.release(reservation!);
   const outcomes=await Promise.allSettled([
    db.updateHouse(houseId,created.editToken,{...settings,capRunUsdc:"5000",capDayUsdc:"5000"}),
    db.store.reserve(run,10000n),
   ]);
   const budget=await sql`SELECT cap_day_usdc,(SELECT COALESCE(SUM(amount_usdc),0) FROM reservations WHERE operator_id=${owner} AND state='reserved') AS reserved FROM operators WHERE id=${owner}`;
   expect(BigInt(String(budget[0].reserved))<=BigInt(String(budget[0].cap_day_usdc))).toBe(true);
   expect(outcomes.some(o=>o.status==='fulfilled')).toBe(true);
   // Force a second-statement UUID collision: the first operator insert must roll back.
   const orphanOwner=randomUUID();
   vi.mocked(randomUUID).mockReturnValueOnce(orphanOwner).mockReturnValueOnce(houseId as ReturnType<typeof randomUUID>);
   await expect(db.createHouse(settings,randomBytes(32).toString("hex"))).rejects.toThrow();
   expect((await sql`SELECT id FROM operators WHERE id=${orphanOwner}`)).toHaveLength(0);
  } finally {
   vi.mocked(randomUUID).mockReset();
   if(owner) await sql.transaction([
    sql`DELETE FROM cards WHERE run_id IN (SELECT id FROM runs WHERE house_id=${houseId})`,
    sql`DELETE FROM reservations WHERE operator_id=${owner}`,
    sql`DELETE FROM runs WHERE house_id=${houseId}`,
    sql`DELETE FROM tasks WHERE house_id=${houseId}`,
    sql`DELETE FROM houses WHERE id=${houseId}`,
    sql`DELETE FROM operators WHERE id=${owner}`,
   ]);
  }
 },30_000);
 test("rain and cold settings round-trip, and a rain card ticks only rain jobs",async()=>{
  const sql=neon(process.env.DATABASE_URL!); const db=makeDatabase(process.env.DATABASE_URL!);
  let houseId:string|undefined;let owner:string|undefined;
  try {
   const wet={...settings,rainOn:true,coldBelowC:18,tasks:[{label:"Water",deadlineLocal:"08:00"},{label:"Cover the feed",deadlineLocal:"09:00",when:"rain"}]};
   const created=await db.createHouse(wet,randomBytes(32).toString("hex"));houseId=created.id;
   owner=String((await sql`SELECT operator_id FROM houses WHERE id=${houseId}`)[0].operator_id);
   const saved=(await db.houseSettingsForToken(houseId,created.editToken))!;
   expect(saved).toMatchObject({rainOn:true,coldBelowC:18});expect(saved.tasks[1].metadata.when).toBe("rain");
   const house=(await db.houseForToken(houseId,created.editToken))!;
   expect((await db.housesDueForRun("2099-01-01")).find(h=>h.id===houseId)).toMatchObject({rainOn:true,coldBelowC:18});
   const run=await db.store.createRun(house,"2099-01-01",new Date());
   const token="d".repeat(48);
   await db.store.completeRun(run,{result:"quiet",showTasks:false,gapC:1,conditions:{rain:"one"}},0n,token);
   const card=(await db.cardForToken(token))!;
   expect(card.conditions).toEqual({rain:"one"});
   expect(await db.setTaskDone(token,0,true)).toBe(false);
   expect(await db.setTaskDone(token,1,true)).toBe(true);
   expect((await db.houseRuns(houseId))[0].conditions).toEqual({rain:"one"});
   expect(await db.updateHouse(houseId,created.editToken,{...settings})).toBe(true);
   expect(await db.houseSettingsForToken(houseId,created.editToken)).toMatchObject({rainOn:false,coldBelowC:null});
  } finally {
   if(owner) await sql.transaction([
    sql`DELETE FROM cards WHERE run_id IN (SELECT id FROM runs WHERE house_id=${houseId})`,
    sql`DELETE FROM runs WHERE house_id=${houseId}`,
    sql`DELETE FROM tasks WHERE house_id=${houseId}`,
    sql`DELETE FROM houses WHERE id=${houseId}`,
    sql`DELETE FROM operators WHERE id=${owner}`,
   ]);
  }
 },30_000);
});
