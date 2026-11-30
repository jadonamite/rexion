import { FORECAST_INTENT, type Model } from "./intents";

export const FAMILY_MAP: Readonly<Record<string, Model>> = {
  "zk-sky-forecast2": "ecmwf",
  "wxf-7timer": "gfs",
};
export type Miner = { id: string; slug: string; family: Model; score: number; price: bigint };

export function rankMiners(raw: unknown): Miner[] {
  if (!Array.isArray(raw)) throw new Error("Invalid miner directory");
  return raw.flatMap((value): Miner[] => {
    if (!value || typeof value !== "object") return [];
    const m = value as Record<string, unknown>;
    const family = typeof m.slug === "string" ? FAMILY_MAP[m.slug] : undefined;
    if (!family || m.activation_status !== "active" || typeof m.id !== "string" || !Array.isArray(m.supported_intents) || !m.supported_intents.includes(FORECAST_INTENT)) return [];
    if (typeof m.min_price_usdc !== "number" || !Number.isSafeInteger(m.min_price_usdc) || m.min_price_usdc <= 0) return [];
    const scores = Array.isArray(m.scores) ? m.scores.filter(s => s.intent_id === FORECAST_INTENT && typeof s.score === "number" && Number.isFinite(s.score)).sort((a,b) => b.epoch_id - a.epoch_id) : [];
    if (!scores.length) return [];
    return [{ id: m.id, slug: String(m.slug), family, score: scores[0].score, price: BigInt(m.min_price_usdc) }];
  }).sort((a,b) => b.score - a.score || a.id.localeCompare(b.id));
}

export async function listMiners(baseUrl: string, get: typeof fetch = fetch): Promise<Miner[]> {
  const response = await get(`${baseUrl}/api/miners?intent=${FORECAST_INTENT}`, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error("Miner directory unavailable");
  return rankMiners(await response.json());
}

// Paid or ambiguous failures stop the family; only a proven free refusal permits another candidate.
export async function withFreeFallthrough<T extends { status: number; receipt: unknown; refused?: unknown }>(
  candidates: Miner[], family: Model, buy: (miner: Miner) => Promise<T>,
): Promise<{ miner: Miner; response: T } | undefined> {
  for (const miner of candidates.filter(m => m.family === family)) {
    const response = await buy(miner);
    if ((response.status === 422 || response.refused !== undefined) && !response.receipt) continue;
    return { miner, response };
  }
  return undefined;
}
