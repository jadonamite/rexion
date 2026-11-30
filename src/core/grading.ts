// Buys the observed high for each town and day that had runs, then grades every run of that day.
import { gradeRun, type Grade, type GradedForecast } from "./grade";
import type { Result } from "./decide";
import { paidAmount } from "./run";
import { townById } from "./towns";
import { lagosDate } from "../telegraph/intents";
import { observationRequest, validateObservation, type Observation, type ObservationMiner, type ObservationRequest, type ObsKind } from "../telegraph/observe";
import type { AskResult } from "../telegraph/client";

export type DueRun = { id: string; town: string; forecastDate: string; result: Result; showTasks: boolean; thresholdC: number; forecasts: GradedForecast[] };
export type StoredObservation = { purchaseId: string; maxC: number; kind: ObsKind };
export interface GradeStore {
  dueRuns(today: string, oldest: string): Promise<DueRun[]>;
  findObservation(town: string, date: string): Promise<StoredObservation | null>;
  reserveObservation(amount: bigint): Promise<string | null>;
  settle(reservationId: string, actual: bigint): Promise<void>;
  release(reservationId: string): Promise<void>;
  startObservation(p: { town: string; date: string; miner: ObservationMiner; request: ObservationRequest; reservationId: string }): Promise<string>;
  finishObservation(id: string, p: { response?: AskResult; observation: Observation; cost: bigint }): Promise<void>;
  saveGrade(runId: string, observation: StoredObservation, grade: Grade): Promise<void>;
}
export type GradeDependencies = {
  store: GradeStore; miners: () => Promise<ObservationMiner[]>;
  buy: (miner: ObservationMiner, request: ObservationRequest, maxAmount: bigint) => Promise<AskResult>;
  maxPerCall: bigint; now?: () => Date;
};
export const GRADE_LOOKBACK_DAYS = 7;
const MAX_PAID_ATTEMPTS = 2;
type BuyOutcome = { observation: StoredObservation | null; uncertain: boolean; capped: boolean };

async function buyObservation(townId: string, date: string, miners: ObservationMiner[], deps: GradeDependencies): Promise<BuyOutcome> {
  const town = townById(townId);
  if (!town) return { observation: null, uncertain: false, capped: false };
  const request = observationRequest(town, date);
  let paid = 0;
  for (const miner of miners.filter(m => m.price <= deps.maxPerCall)) {
    if (paid >= MAX_PAID_ATTEMPTS) break;
    const reservationId = await deps.store.reserveObservation(miner.price);
    if (!reservationId) return { observation: null, uncertain: false, capped: true };
    const purchaseId = await deps.store.startObservation({ town: town.id, date, miner, request, reservationId });
    let response: AskResult;
    try { response = await deps.buy(miner, request, miner.price); }
    catch {
      // The payment may have gone through; keep the reservation and stop buying.
      await deps.store.finishObservation(purchaseId, { observation: { usable: false, reason: "error" }, cost: 0n });
      return { observation: null, uncertain: true, capped: false };
    }
    if (!response.receipt) {
      if (response.status === 200) {
        await deps.store.finishObservation(purchaseId, { response, observation: { usable: false, reason: "error" }, cost: 0n });
        return { observation: null, uncertain: true, capped: false };
      }
      // An error with no receipt was not charged: try the next source.
      await deps.store.release(reservationId);
      await deps.store.finishObservation(purchaseId, { response, observation: { usable: false, reason: "error" }, cost: 0n });
      continue;
    }
    const cost = paidAmount(response, miner.price);
    if (cost === null) {
      await deps.store.finishObservation(purchaseId, { response, observation: { usable: false, reason: "error" }, cost: 0n });
      return { observation: null, uncertain: true, capped: false };
    }
    await deps.store.settle(reservationId, cost);
    paid++;
    const observation = validateObservation({ town, date, kind: miner.kind, status: response.status, body: response.body });
    await deps.store.finishObservation(purchaseId, { response, observation, cost });
    if (observation.usable) return { observation: { purchaseId, maxC: observation.maxC, kind: observation.kind }, uncertain: false, capped: false };
  }
  return { observation: null, uncertain: false, capped: false };
}

export async function gradeDue(deps: GradeDependencies) {
  const now = (deps.now ?? (() => new Date()))();
  const today = lagosDate(now);
  const oldest = lagosDate(new Date(now.getTime() - GRADE_LOOKBACK_DAYS * 86_400_000));
  const runs = await deps.store.dueRuns(today, oldest);
  const groups = new Map<string, DueRun[]>();
  for (const run of runs) groups.set(`${run.town}|${run.forecastDate}`, [...(groups.get(`${run.town}|${run.forecastDate}`) ?? []), run]);
  const summary = { due: runs.length, graded: 0, observationsBought: 0, unobserved: 0, stopped: null as null | "payment_unconfirmed" | "wallet_cap" };
  let miners: ObservationMiner[] | null = null;
  for (const [key, list] of groups) {
    const [town, date] = key.split("|");
    let observation = await deps.store.findObservation(town, date);
    if (!observation) {
      miners ??= await deps.miners();
      const bought = await buyObservation(town, date, miners, deps);
      if (bought.uncertain) { summary.stopped = "payment_unconfirmed"; break; }
      if (bought.capped) { summary.stopped = "wallet_cap"; break; }
      observation = bought.observation;
      if (observation) summary.observationsBought++;
    }
    if (!observation) { summary.unobserved += list.length; continue; }
    for (const run of list) {
      await deps.store.saveGrade(run.id, observation, gradeRun({ result: run.result, showTasks: run.showTasks, thresholdC: run.thresholdC, observedMaxC: observation.maxC, forecasts: run.forecasts }));
      summary.graded++;
    }
  }
  return summary;
}
