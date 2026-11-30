import { cronSecret, databaseUrl, paymentConfig } from "../../../../config";
import { cronAuthorized } from "../../../../core/cron";
import { gradeDue } from "../../../../core/grading";
import { makeDatabase } from "../../../../db/queries";
import { makeTelegraph } from "../../../../telegraph/client";
import { listObservationMiners } from "../../../../telegraph/observe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;
// Scheduled at 09:00 UTC, which is 10:00 in Lagos, the morning after each forecast day.
export async function GET(request: Request) {
  let secret: string;
  try { secret = cronSecret(); } catch { return Response.json({ error: "Scheduler not configured" }, { status: 503 }); }
  if (!cronAuthorized(request, secret)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const db = makeDatabase(databaseUrl());
  const config = paymentConfig();
  const telegraph = makeTelegraph(config);
  const summary = await gradeDue({ store: db.gradeStore, miners: () => listObservationMiners(config.baseUrl), buy: (miner, body, max) => telegraph.askMiner(miner.id, body, undefined, max), maxPerCall: config.maxPerCall });
  return Response.json(summary, { headers: { "Cache-Control": "no-store" } });
}
