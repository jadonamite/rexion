import { randomBytes } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { describe, expect, test } from "vitest";
import { makeDatabase, tokenHash } from "../src/db/queries";
import { runHouse } from "../src/core/run";
import { gradeDue } from "../src/core/grading";
import sky from "./fixtures/live/zk-sky-native.json";
import timer from "./fixtures/live/7timer-native.json";
import counterproof from "./fixtures/live/observation-kano-counterproof-weather-verify.json";
import type { AskResult } from "../src/telegraph/client";

const describeDatabase = process.env.DATABASE_URL ? describe : describe.skip;
describeDatabase("persisted grading", () => {
  test("a finished run is due once, graded from a stored observation, and leaves the due list", async () => {
    const sql = neon(process.env.DATABASE_URL!); const db = makeDatabase(process.env.DATABASE_URL!);
    let operatorId: string | undefined, houseId: string | undefined;
    const obsIds: string[] = [];
    try {
      operatorId = String((await sql`INSERT INTO operators(cap_run_usdc,cap_day_usdc) VALUES(20000,40000) RETURNING id`)[0].id);
      houseId = String((await sql`INSERT INTO houses(operator_id,edit_token_hash,town,house_type,threshold_c,lead_hours) VALUES(${operatorId},${tokenHash(randomBytes(24).toString("hex"))},'kano','open_sided',34,2) RETURNING id`)[0].id);
      await sql`INSERT INTO tasks(house_id,label,deadline_local,position) VALUES(${houseId},'Fill water lines','08:00',0)`;
      expect((await db.housesDueForRun("2026-11-19")).some(h => h.id === houseId)).toBe(true);
      const house = (await db.housesDueForRun("2026-11-19")).find(h => h.id === houseId)!;
      expect(house.tasks[0]).toMatchObject({ label: "Fill water lines", deadlineLocal: "08:00" });
      const run = await runHouse(house, { store: db.store, maxPerCall: 10000n, now: () => new Date("2026-11-18T13:15:00Z"), miners: async () => [
        { id: "73156", slug: "zk-sky-forecast2", family: "ecmwf", score: .8, price: 10000n },
        { id: "35006", slug: "wxf-7timer", family: "gfs", score: .9, price: 10000n },
      ], buy: async m => structuredClone(m.family === "ecmwf" ? sky : timer) as AskResult });
      expect(run.result).toBe("heat_job");
      // A run made hours earlier (Check now in the day) does not stop the evening check.
      expect((await db.housesDueForRun("2026-11-19")).some(h => h.id === houseId)).toBe(true);
      await sql`UPDATE runs SET started_at=now() WHERE house_id=${houseId}`;
      expect((await db.housesDueForRun("2026-11-19")).some(h => h.id === houseId)).toBe(false);

      const store = { ...db.gradeStore, dueRuns: async (t: string, o: string) => (await db.gradeStore.dueRuns(t, o)).filter(r => r.id === run.runId) };
      const due = await store.dueRuns("2026-11-20", "2026-11-13");
      expect(due).toHaveLength(1);
      expect(due[0]).toMatchObject({ town: "kano", forecastDate: "2026-11-19", thresholdC: 34, showTasks: true });
      expect(due[0].forecasts).toHaveLength(2);
      const answer = structuredClone(counterproof) as any; answer.body.result.date = "2026-11-19";
      const realFind = store.findObservation;
      const summary = await gradeDue({ store: { ...store, findObservation: async () => null, startObservation: async p => { const id = await db.gradeStore.startObservation(p); obsIds.push(id); return id; } },
        miners: async () => [{ id: "731004", slug: "counterproof-weather-verify", kind: "reanalysis", score: .1, price: 10000n }],
        buy: async () => answer as AskResult, maxPerCall: 10000n, now: () => new Date("2026-11-20T09:00:00Z") });
      expect(summary).toMatchObject({ graded: 1, observationsBought: 1, stopped: null });
      expect(await realFind("kano", "2026-11-19")).toMatchObject({ maxC: 34, kind: "reanalysis" });
      const grade = (await sql`SELECT verdict,observed_max_c,obs_kind,provider_errors FROM grades WHERE run_id=${run.runId}`)[0];
      expect(grade).toMatchObject({ verdict: "hit", observed_max_c: 34, obs_kind: "reanalysis" });
      expect(grade.provider_errors).toHaveLength(2);
      expect(await store.dueRuns("2026-11-20", "2026-11-13")).toHaveLength(0);
      const history = await db.houseRuns(houseId);
      expect(history[0]).toMatchObject({ forecast_date: "2026-11-19", result: "heat_job", verdict: "hit" });
      expect(history[0].card_token).toMatch(/^[a-f0-9]{48}$/);
      const obsReservation = (await sql`SELECT r.operator_id,r.run_id,r.state FROM reservations r JOIN purchases p ON p.reservation_id=r.id WHERE p.id=${obsIds[0]}`)[0];
      expect(obsReservation).toMatchObject({ operator_id: null, run_id: null, state: "settled" });
    } finally {
      const obsReservations = obsIds.length ? (await sql`SELECT reservation_id FROM purchases WHERE id = ANY(${obsIds}::uuid[])`).map(r => String(r.reservation_id)) : [];
      if (operatorId) await sql.transaction([
        sql`DELETE FROM grades WHERE run_id IN (SELECT id FROM runs WHERE house_id=${houseId})`,
        sql`DELETE FROM cards WHERE run_id IN (SELECT id FROM runs WHERE house_id=${houseId})`,
        sql`DELETE FROM purchases WHERE run_id IN (SELECT id FROM runs WHERE house_id=${houseId}) OR id = ANY(${obsIds}::uuid[])`,
        sql`DELETE FROM reservations WHERE operator_id=${operatorId} OR id = ANY(${obsReservations}::uuid[])`,
        sql`DELETE FROM runs WHERE house_id=${houseId}`,
        sql`DELETE FROM tasks WHERE house_id=${houseId}`,
        sql`DELETE FROM houses WHERE id=${houseId}`,
        sql`DELETE FROM operators WHERE id=${operatorId}`,
      ]);
    }
  }, 60_000);
});
