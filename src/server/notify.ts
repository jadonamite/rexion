// Sends the evening notifications for one finished check. Dead subscriptions are removed.
import webpush from "web-push";
import { vapidKeys } from "../config";
import { pushMessages } from "../core/push";
import { townById } from "../core/towns";
import type { Conditions, Result } from "../core/decide";
import type { makeDatabase } from "../db/queries";

type Db = ReturnType<typeof makeDatabase>;

export async function notifyHouse(db: Db, houseId: string, run: { result: Result; showTasks?: boolean; cardToken: string | null; conditions?: Conditions }) {
  const keys = vapidKeys();
  if (!keys) { console.log(`web push house=${houseId} skipped: no VAPID keys`); return { sent: 0 }; }
  const t = await db.pushTargets(houseId);
  if (!t || !t.subs.length) { console.log(`web push house=${houseId} skipped: no subscriptions`); return { sent: 0 }; }
  const m = pushMessages({ place: townById(t.town)?.name ?? t.town, thresholdC: t.thresholdC, result: run.result, showTasks: Boolean(run.showTasks), houseUrl: t.slug ? `/h/${t.slug}` : "/", cardToken: run.cardToken, conditions: run.conditions });
  webpush.setVapidDetails(keys.subject, keys.publicKey, keys.privateKey);
  let sent = 0;
  for (const sub of t.subs) {
    const msg = sub.role === "farmer" ? m.farmer : m.worker;
    if (!msg) continue;
    const host = pushHost(sub.endpoint);
    try {
      const res = await webpush.sendNotification(sub, JSON.stringify(msg), { TTL: 12 * 3600, urgency: "high" });
      sent++;
      await record(db, houseId, sub.role, host, res.statusCode, null);
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      await record(db, houseId, sub.role, host, code ?? null, code ? null : errorName(e));
      if (code === 404 || code === 410) await db.dropPushEndpoint(sub.endpoint);
    }
  }
  return { sent };
}

// Only the push service's host is kept, never the endpoint path or keys.
export function pushHost(endpoint: string): string {
  try { return new URL(endpoint).host; } catch { return "unknown"; }
}
const errorName = (e: unknown) => String((e as { code?: unknown; name?: unknown })?.code ?? (e as { name?: unknown })?.name ?? "error").slice(0, 60);

async function record(db: Db, houseId: string, role: string, host: string, status: number | null, error: string | null) {
  console.log(`web push house=${houseId} role=${role} host=${host} status=${status ?? "none"}${error ? ` error=${error}` : ""}`);
  try { await db.logPushSend(houseId, role, host, status, error); } catch { /* the log never stops a send */ }
}
