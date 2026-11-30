// Observed daily high for a town and past date: station miners first, reanalysis after.
import { locationMatches, requestLabel, townById, type Town } from "../core/towns";

export const OBSERVATION_INTENT = "WEATHER_FORECAST_VERIFY_GENERAL";
export type ObsKind = "station" | "reanalysis";
export const OBSERVATION_KINDS: Readonly<Record<string, ObsKind>> = {
  "zk-wxobs": "station",
  "zk-wxrecord": "station",
  "oathcast-forecast-verify": "reanalysis",
  "counterproof-weather-verify": "reanalysis",
};
export type ObservationMiner = { id: string; slug: string; kind: ObsKind; score: number; price: bigint };
export type ObservationRequest = { intent: typeof OBSERVATION_INTENT; params: { location: string; date: string } };
export type Observation = { usable: true; maxC: number; kind: ObsKind } | { usable: false; reason: "error" | "no_answer" | "wrong_place" | "wrong_date" | "out_of_range" };

export function rankObservationMiners(raw: unknown): ObservationMiner[] {
  if (!Array.isArray(raw)) throw new Error("Invalid miner directory");
  const kindOrder: Record<ObsKind, number> = { station: 0, reanalysis: 1 };
  return raw.flatMap((value): ObservationMiner[] => {
    const m = value as Record<string, unknown> | null;
    const kind = typeof m?.slug === "string" ? OBSERVATION_KINDS[m.slug] : undefined;
    if (!m || !kind || m.activation_status !== "active" || typeof m.id !== "string") return [];
    if (typeof m.min_price_usdc !== "number" || !Number.isSafeInteger(m.min_price_usdc) || m.min_price_usdc <= 0) return [];
    const scores = Array.isArray(m.scores) ? m.scores.filter(s => s?.intent_id === OBSERVATION_INTENT && typeof s.score === "number").sort((a, b) => b.epoch_id - a.epoch_id) : [];
    return [{ id: m.id, slug: m.slug as string, kind, score: scores[0]?.score ?? 0, price: BigInt(m.min_price_usdc) }];
  }).sort((a, b) => kindOrder[a.kind] - kindOrder[b.kind] || b.score - a.score || a.id.localeCompare(b.id));
}

export async function listObservationMiners(baseUrl: string, get: typeof fetch = fetch): Promise<ObservationMiner[]> {
  const response = await get(`${baseUrl}/api/miners?intent=${OBSERVATION_INTENT}`, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error("Miner directory unavailable");
  return rankObservationMiners(await response.json());
}

// Only the fixed town label and a date leave the server.
export function observationRequest(town: Town, date: string): ObservationRequest {
  const known = townById(town.id);
  if (!known || known.name !== town.name || known.state !== town.state) throw new Error("Unknown town");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(`${date}T00:00:00Z`))) throw new Error("Invalid date");
  return { intent: OBSERVATION_INTENT, params: { location: requestLabel(known), date } };
}

export function validateObservation(input: { town: Town; date: string; kind: ObsKind; status: number; body: unknown }): Observation {
  if (input.status !== 200) return { usable: false, reason: "error" };
  const body = input.body as Record<string, unknown> | null;
  const result = body?.result as Record<string, unknown> | null | undefined;
  if (!result || typeof result !== "object") return { usable: false, reason: "no_answer" };
  if (!locationMatches(input.town, result.location)) return { usable: false, reason: "wrong_place" };
  if (result.date !== input.date) return { usable: false, reason: "wrong_date" };
  const status = (body?.field_status as Record<string, unknown> | undefined)?.temp_max_c;
  const max = result.temp_max_c;
  if ((status !== undefined && status !== "ok") || typeof max !== "number" || !Number.isFinite(max) || max < -30 || max > 60) return { usable: false, reason: "out_of_range" };
  return { usable: true, maxC: max, kind: input.kind };
}
