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
  if (!keys) return { sent: 0 };
  const t = await db.pushTargets(houseId);
  if (!t || !t.subs.length) return { sent: 0 };
  const m = pushMessages({ place: townById(t.town)?.name ?? t.town, thresholdC: t.thresholdC, result: run.result, showTasks: Boolean(run.showTasks), houseUrl: t.slug ? `/h/${t.slug}` : "/", cardToken: run.cardToken, conditions: run.conditions });
  webpush.setVapidDetails(keys.subject, keys.publicKey, keys.privateKey);
  let sent = 0;
  for (const sub of t.subs) {
    const msg = sub.role === "farmer" ? m.farmer : m.worker;
    if (!msg) continue;
    try {
      await webpush.sendNotification(sub, JSON.stringify(msg), { TTL: 12 * 3600, urgency: "high" });
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await db.dropPushEndpoint(sub.endpoint);
    }
  }
  return { sent };
}
