import { expect, test } from "vitest";
import { TOWNS, townById } from "../src/core/towns";
import { gradeDue, type DueRun, type GradeStore, type StoredObservation } from "../src/core/grading";
import { observationRequest, rankObservationMiners, validateObservation, type ObservationMiner } from "../src/telegraph/observe";
import { cronAuthorized } from "../src/core/cron";
import counterproof from "./fixtures/live/observation-kano-counterproof-weather-verify.json";
import oathcast from "./fixtures/live/observation-kano-oathcast-forecast-verify.json";
import noStation from "./fixtures/live/observation-kano-zk-wxrecord-no-station.json";
import type { AskResult } from "../src/telegraph/client";

const kano = townById("kano")!;
test("observation requests carry only the fixed town label and a date", () => {
  for (const town of TOWNS) {
    const r = observationRequest(town, "2026-11-29");
    expect(Object.keys(r.params)).toEqual(["location", "date"]);
    expect(r.params.location).toBe(`${town.name}, Nigeria`);
  }
  expect(() => observationRequest({ ...kano, name: "Farm 12.0011, 8.5" }, "2026-11-29")).toThrow();
  expect(() => observationRequest(kano, "yesterday")).toThrow();
});

test("recorded reanalysis answers validate; wrong date, place and failures do not", () => {
  expect(validateObservation({ town: kano, date: "2026-11-29", kind: "reanalysis", status: 200, body: counterproof.body })).toEqual({ usable: true, maxC: 34, kind: "reanalysis" });
  expect(validateObservation({ town: kano, date: "2026-11-30", kind: "reanalysis", status: 200, body: counterproof.body })).toMatchObject({ usable: false, reason: "wrong_date" });
  expect(validateObservation({ town: townById("lagos")!, date: "2026-11-29", kind: "reanalysis", status: 200, body: counterproof.body })).toMatchObject({ usable: false, reason: "wrong_place" });
  expect(validateObservation({ town: kano, date: "2026-11-28", kind: "station", status: noStation.status, body: noStation.body })).toMatchObject({ usable: false, reason: "error" });
  const flagged = structuredClone(counterproof.body) as any; flagged.field_status.temp_max_c = "missing";
  expect(validateObservation({ town: kano, date: "2026-11-29", kind: "reanalysis", status: 200, body: flagged })).toMatchObject({ usable: false, reason: "out_of_range" });
});

test("station miners rank ahead of reanalysis; unknown miners are ignored", () => {
  const raw = [
    { id: "1", slug: "oathcast-forecast-verify", activation_status: "active", min_price_usdc: 10000, scores: [{ intent_id: "WEATHER_FORECAST_VERIFY_GENERAL", score: 0.9, epoch_id: 1 }] },
    { id: "2", slug: "zk-wxobs", activation_status: "active", min_price_usdc: 10000, scores: [] },
    { id: "3", slug: "wxfv-om", activation_status: "active", min_price_usdc: 10000, scores: [] },
    { id: "4", slug: "zk-wxrecord", activation_status: "paused", min_price_usdc: 10000, scores: [] },
  ];
  expect(rankObservationMiners(raw).map(m => m.slug)).toEqual(["zk-wxobs", "oathcast-forecast-verify"]);
});

test("cron routes accept only the configured secret", () => {
  const secret = "s".repeat(40);
  expect(cronAuthorized(new Request("http://x", { headers: { authorization: `Bearer ${secret}` } }), secret)).toBe(true);
  expect(cronAuthorized(new Request("http://x", { headers: { authorization: `Bearer ${secret}x` } }), secret)).toBe(false);
  expect(cronAuthorized(new Request("http://x"), secret)).toBe(false);
});

const miners: ObservationMiner[] = [
  { id: "79448", slug: "zk-wxrecord", kind: "station", score: 0.1, price: 10000n },
  { id: "64174", slug: "oathcast-forecast-verify", kind: "reanalysis", score: 0.1, price: 10000n },
  { id: "731004", slug: "counterproof-weather-verify", kind: "reanalysis", score: 0.1, price: 10000n },
];
const run = (id: string, over: Partial<DueRun> = {}): DueRun => ({ id, town: "kano", forecastDate: "2026-11-29", result: "heat_job", showTasks: true, thresholdC: 34, forecasts: [{ purchaseId: "f1", family: "ecmwf", minerSlug: "zk-sky-forecast2", maxC: 35 }], ...over });
function fakeStore(due: DueRun[], existing: StoredObservation | null = null, walletRoom = 10) {
  const log: string[] = [];
  const grades: Record<string, string> = {};
  let n = 0;
  const store: GradeStore = {
    dueRuns: async () => due,
    findObservation: async () => existing,
    reserveObservation: async () => (walletRoom-- > 0 ? `res${++n}` : null),
    settle: async (id, a) => { log.push(`settle ${id} ${a}`); },
    release: async id => { log.push(`release ${id}`); },
    startObservation: async p => { log.push(`start ${p.miner.slug}`); return `obs-${p.miner.slug}`; },
    finishObservation: async (id, p) => { log.push(`finish ${id} ${p.observation.usable ? "ok" : p.observation.reason}`); },
    saveGrade: async (runId, o, g) => { grades[runId] = `${g.verdict}@${o.maxC}/${o.kind}`; },
  };
  return { store, log, grades };
}
const answers: Record<string, AskResult> = {
  "zk-wxrecord": { ...(noStation as any), receipt: null },
  "oathcast-forecast-verify": { ...(counterproof as any), body: { ...counterproof.body, miner_id: "64174" } },
  "counterproof-weather-verify": counterproof as any,
};
const now = () => new Date("2026-11-30T09:00:00Z");

test("free station failure falls through to reanalysis; one observation grades every run of that town and day", async () => {
  const f = fakeStore([run("a"), run("b", { result: "quiet", showTasks: false })]);
  const summary = await gradeDue({ store: f.store, miners: async () => miners, buy: async m => structuredClone(answers[m.slug]), maxPerCall: 10000n, now });
  expect(f.log).toEqual(["start zk-wxrecord", "release res1", "finish obs-zk-wxrecord error", "start oathcast-forecast-verify", "settle res2 10000", "finish obs-oathcast-forecast-verify ok"]);
  expect(f.grades).toEqual({ a: "hit@34/reanalysis", b: "miss@34/reanalysis" });
  expect(summary).toMatchObject({ due: 2, graded: 2, observationsBought: 1, stopped: null });
});

test("a stored observation is reused without buying", async () => {
  const f = fakeStore([run("a")], { purchaseId: "p", maxC: 30, kind: "reanalysis" });
  await gradeDue({ store: f.store, miners: async () => { throw new Error("must not list"); }, buy: async () => { throw new Error("must not buy"); }, maxPerCall: 10000n, now });
  expect(f.grades).toEqual({ a: "false_alarm@30/reanalysis" });
});

test("an uncertain payment keeps its reservation and stops all grading", async () => {
  const f = fakeStore([run("a"), run("b", { town: "lagos" })]);
  const summary = await gradeDue({ store: f.store, miners: async () => miners.slice(1), buy: async () => { throw new Error("socket closed"); }, maxPerCall: 10000n, now });
  expect(f.log.some(l => l.startsWith("release") || l.startsWith("settle"))).toBe(false);
  expect(summary.stopped).toBe("payment_unconfirmed");
  expect(f.grades).toEqual({});
});

test("the wallet budget stops observation buying", async () => {
  const f = fakeStore([run("a")], null, 0);
  const summary = await gradeDue({ store: f.store, miners: async () => miners, buy: async () => { throw new Error("must not buy"); }, maxPerCall: 10000n, now });
  expect(summary.stopped).toBe("wallet_cap");
});

test("paid but unusable answers stop after two paid attempts", async () => {
  const f = fakeStore([run("a", { forecastDate: "2026-11-28" })]);
  const summary = await gradeDue({ store: f.store, miners: async () => [...miners.slice(1), { ...miners[1], id: "9", slug: "extra" }], buy: async m => structuredClone(answers["counterproof-weather-verify"]), maxPerCall: 10000n, now });
  expect(f.log.filter(l => l.startsWith("settle"))).toHaveLength(2);
  expect(summary).toMatchObject({ graded: 0, unobserved: 1 });
});
