import { cronSecret, databaseUrl, paymentConfig } from "../../../../config";
import { cronAuthorized } from "../../../../core/cron";
import { runHouse } from "../../../../core/run";
import { makeDatabase } from "../../../../db/queries";
import { makeTelegraph } from "../../../../telegraph/client";
import { tomorrowLagos } from "../../../../telegraph/intents";
import { listMiners, type Miner } from "../../../../telegraph/miners";
import { notifyHouse } from "../../../../server/notify";
import { sendEveningCards } from "../../../../server/whatsapp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;
// Scheduled at 20:00 UTC, which is 21:00 in Lagos (no daylight saving).
export async function GET(request: Request) {
  let secret: string;
  try { secret = cronSecret(); } catch { return Response.json({ error: "Scheduler not configured" }, { status: 503 }); }
  if (!cronAuthorized(request, secret)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const db = makeDatabase(databaseUrl());
  const config = paymentConfig();
  const telegraph = makeTelegraph(config);
  const houses = await db.housesDueForRun(tomorrowLagos(new Date()));
  let miners: Promise<Miner[]> | null = null;
  const counts: Record<string, number> = {};
  for (const house of houses) {
    const result = await runHouse(house, { store: db.store, miners: () => (miners ??= listMiners(config.baseUrl)), buy: (miner, body, max) => telegraph.askMiner(miner.id, body, undefined, max), maxPerCall: config.maxPerCall });
    counts[result.result] = (counts[result.result] ?? 0) + 1;
    // A failed notification never fails the check.
    try { await notifyHouse(db, house.id, result); } catch { /* the house page still shows the result */ }
    try { await sendEveningCards(db, house.id, result); } catch { /* WhatsApp is extra; the check stands */ }
  }
  return Response.json({ houses: houses.length, results: counts }, { headers: { "Cache-Control": "no-store" } });
}
