// What a phone is told after an evening check, and the shape of a subscription a browser sends.
import type { Conditions, Result } from "./decide";
import { weatherTitle } from "./weatherCopy";

export type PushRole = "farmer" | "worker";
export type PushSubscriptionInput = { endpoint: string; keys: { p256dh: string; auth: string } };
export type PushMessage = { title: string; body: string; url: string; tag: string };

const b64url = /^[A-Za-z0-9_-]+=*$/;
export function readSubscription(raw: unknown): PushSubscriptionInput | null {
  if (!raw || typeof raw !== "object") return null;
  const s = raw as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  if (typeof s.endpoint !== "string" || s.endpoint.length > 1000) return null;
  let url: URL;
  try { url = new URL(s.endpoint); } catch { return null; }
  if (url.protocol !== "https:") return null;
  const { p256dh, auth } = s.keys ?? {};
  if (typeof p256dh !== "string" || typeof auth !== "string" || p256dh.length > 200 || auth.length > 100 || !b64url.test(p256dh) || !b64url.test(auth)) return null;
  return { endpoint: s.endpoint, keys: { p256dh, auth } };
}

// The farmer hears about every evening that needs them; workers only when there are jobs on a card.
// Rain and cold add a line to the heat message, or make their own message on a night that is not hot.
export function pushMessages(p: { place: string; thresholdC: number; result: Result; showTasks: boolean; houseUrl: string; cardToken: string | null; conditions?: Conditions }): { farmer: PushMessage | null; worker: PushMessage | null } {
  const card = p.cardToken ? `/c/${p.cardToken}` : null;
  const tag = "rexion-evening";
  const weather = weatherTitle(p.conditions);
  const also = p.conditions?.rain && p.conditions?.cold ? " Rain and a cold night are forecast too." : p.conditions?.rain ? " Rain is forecast too." : p.conditions?.cold ? " A cold night is forecast too." : "";
  const heat: PushMessage | null =
    p.result === "heat_job" ? { title: `Hot day tomorrow in ${p.place}`, body: `The forecast reaches your ${p.thresholdC} °C limit. Tonight's jobs are ready to send.`, url: p.houseUrl, tag }
    : p.result === "check_disagree" ? { title: p.showTasks ? "Get ready anyway" : "Check the weather", body: p.showTasks ? `The two forecasts for ${p.place} disagree and one reaches your limit. The jobs are ready.` : `The two forecasts for ${p.place} disagree too much to trust either.`, url: p.houseUrl, tag }
    : p.result === "check_no_forecast" || p.result === "check_cap" ? { title: "Check the weather", body: `Rexion could not get two forecasts for ${p.place} tonight.`, url: p.houseUrl, tag }
    : null;
  const farmer: PushMessage | null = heat ? { ...heat, body: heat.body + also }
    : weather ? { title: `${weather} in ${p.place}`, body: "The jobs for your workers are ready to send.", url: p.houseUrl, tag } : null;
  const why = p.showTasks ? `It will be hot in ${p.place}` : p.conditions?.rain && p.conditions?.cold ? `Rain and a cold night are forecast in ${p.place}` : p.conditions?.rain ? `Rain is forecast in ${p.place}` : `A cold night is forecast in ${p.place}`;
  const worker: PushMessage | null = (p.showTasks || weather) && card ? { title: "Jobs for tomorrow", body: `${why}. Open the cards to see what to do and by when.`, url: card, tag } : null;
  return { farmer, worker };
}
