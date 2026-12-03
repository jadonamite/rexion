import { randomBytes } from "node:crypto";
import { DAILY_RUN_LOCAL, type TaskProvenance } from "./houses";
import { anyCondition, decide, decideConditions, type Conditions, type Decision, type Forecast } from "./decide";
import { townById } from "./towns";
import { TOWN_CENTRES } from "./town-centres";
import { forecastRequest, lagosDate, tomorrowLagos, validateForecast, type Model, type NativeRequest, type ValidatedForecast } from "../telegraph/intents";
import type { Miner } from "../telegraph/miners";
import type { AskResult } from "../telegraph/client";

// rainOn and coldBelowC are absent on houses saved before rain and cold warnings existed.
export type House = { id: string; operatorId: string; town: string; thresholdC: number; marginC: number; leadHours: number; rainOn?: boolean; coldBelowC?: number | null; tasks: { label: string; deadlineLocal: string; position: number; metadata?: TaskProvenance }[] };
export type RunDecision = Decision & { conditions: Conditions };
export type PurchaseStart = { runId: string; town: string; targetDate: string; miner: Miner; request: NativeRequest; reservationId: string };
export type PurchaseFinish = { response?: AskResult; forecast: ValidatedForecast; cost: bigint };
export interface RunStore {
  createRun(house: House, targetDate: string, now: Date): Promise<string>;
  reserve(runId: string, amount: bigint): Promise<string | null>;
  settle(reservationId: string, actual: bigint): Promise<void>;
  release(reservationId: string): Promise<void>;
  startPurchase(purchase: PurchaseStart): Promise<string>;
  finishPurchase(id: string, purchase: PurchaseFinish): Promise<void>;
  completeRun(id: string, decision: RunDecision, cost: bigint, cardToken: string | null): Promise<void>;
  failRun(id: string, reason: string): Promise<void>;
}
export type RunDependencies = { store: RunStore; miners: () => Promise<Miner[]>; buy: (miner: Miner, request: NativeRequest, maxAmount: bigint) => Promise<AskResult>; maxPerCall: bigint; now?: () => Date };

// The nightly run starts a little after its 21:00 Lagos slot. Setup checks lead time against the slot,
// so the run does too; any other start (a manual check) is measured from the moment it starts.
export function leadReference(started: Date): Date {
  const slot = new Date(`${lagosDate(started)}T${DAILY_RUN_LOCAL}:00+01:00`);
  const late = started.getTime() - slot.getTime();
  return late >= 0 && late < 3_600_000 ? slot : started;
}

export function leadTimeHolds(house: House, date: string, issuedAt: Date): boolean {
  if (!house.tasks.length || !Number.isFinite(house.leadHours) || house.leadHours < 0) return false;
  return house.tasks.every(t => {
    if (!/^([01]\d|2[0-3]):[0-5]\d(?::00)?$/.test(t.deadlineLocal)) return false;
    const deadline = Date.parse(`${date}T${t.deadlineLocal.slice(0,5)}:00+01:00`);
    return deadline - issuedAt.getTime() >= house.leadHours * 3_600_000;
  });
}

export function paidAmount(response: AskResult, reserved: bigint): bigint | null {
  const receipt = response.receipt as Record<string, unknown> | null;
  const raw = receipt?.amount_uusdc;
  if (typeof raw === "string" && /^\d+$/.test(raw)) {
    const amount = BigInt(raw);
    if (amount <= reserved) return amount;
    throw new Error("Receipt exceeds reserved spend");
  }
  return null;
}

export async function runHouse(house: House, deps: RunDependencies) {
  const clock = deps.now ?? (() => new Date());
  const started = clock();
  const targetDate = tomorrowLagos(started);
  const town = townById(house.town);
  if (!town) throw new Error("Unknown town");
  if (deps.maxPerCall <= 0n) throw new Error("Invalid per-call cap");
  const runId = await deps.store.createRun(house, targetDate, started);
  let total = 0n;
  let uncertainPayment = false;
  try {
    if (!leadTimeHolds(house, targetDate, leadReference(started))) {
      await deps.store.failRun(runId, "insufficient_lead_time");
      return { runId, result: "check_no_forecast" as const, cardToken: null };
    }
    const miners = await deps.miners();
    const results: Forecast[] = [];
    for (const family of ["ecmwf", "gfs"] as Model[]) {
      let forecast: Forecast = { usable: false, reason: "no_answer" };
      const candidates = miners.filter(m => m.family === family && m.price <= deps.maxPerCall);
      for (const miner of candidates) {
        const request = forecastRequest(family, town, TOWN_CENTRES[town.id]);
        // Reserve the listed price; the payment client refuses any challenge above it.
        const reservationId = await deps.store.reserve(runId, miner.price);
        if (!reservationId) { forecast = { usable: false, reason: "cap_reached" }; break; }
        // Store the complete outgoing request before any network call.
        const purchaseId = await deps.store.startPurchase({ runId, town: town.id, targetDate, miner, request, reservationId });
        let response: AskResult;
        try { response = await deps.buy(miner, request, miner.price); }
        catch {
          // Payment may have happened before a connection broke. Keep the reservation open.
          uncertainPayment = true;
          forecast = { usable: false, reason: "error" };
          await deps.store.finishPurchase(purchaseId, { forecast, cost: 0n });
          break;
        }
        if ((response.status === 422 || response.refused !== undefined) && !response.receipt) {
          await deps.store.release(reservationId);
          await deps.store.finishPurchase(purchaseId, { response, forecast: { usable: false, reason: "error" }, cost: 0n });
          continue;
        }
        const cost = paidAmount(response, miner.price);
        if (!response.receipt || cost === null) {
          uncertainPayment = true;
          forecast = { usable: false, reason: "error" };
          await deps.store.finishPurchase(purchaseId, { response, forecast, cost: 0n });
          break;
        }
        await deps.store.settle(reservationId, cost);
        total += cost;
        const purchasedAt = clock();
        const checked = response.receipt && tomorrowLagos(purchasedAt) === targetDate
          ? validateForecast({ model: family, town, centre: TOWN_CENTRES[town.id], request, status: response.status, body: response.body, purchasedAt })
          : { usable: false as const, reason: "error" as const };
        await deps.store.finishPurchase(purchaseId, { response, forecast: checked, cost });
        forecast = checked;
        break;
      }
      results.push(forecast);
      if (uncertainPayment) break;
    }
    if (uncertainPayment) {
      await deps.store.failRun(runId, "payment_unconfirmed");
      return { runId, result: "check_no_forecast" as const, cardToken: null };
    }
    const decision: RunDecision = { ...decide(house.thresholdC, house.marginC, results[0], results[1]), conditions: decideConditions(house, results[0], results[1]) };
    if ((decision.showTasks || anyCondition(decision.conditions)) && !leadTimeHolds(house, targetDate, leadReference(clock()))) {
      await deps.store.failRun(runId, "insufficient_lead_time");
      return { runId, result: "check_no_forecast" as const, cardToken: null };
    }
    const cardToken = decision.result === "quiet" && !anyCondition(decision.conditions) ? null : randomBytes(24).toString("hex");
    await deps.store.completeRun(runId, decision, total, cardToken);
    return { runId, ...decision, cardToken };
  } catch {
    await deps.store.failRun(runId, "run_failed");
    return { runId, result: "check_no_forecast" as const, cardToken: null };
  }
}
