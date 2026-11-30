import { databaseUrl, paymentConfig } from "../../../../../../config";
import { editTokenFromRequest, validHouseId } from "../../../../../../core/houses";
import { makeDatabase } from "../../../../../../db/queries";

export const runtime = "nodejs";
const unauthorized = () => Response.json({ error: "Unauthorized" }, { status: 401, headers: { "Cache-Control": "no-store" } });
// One run with every request sent, every response, receipt and public signal link.
export async function GET(request: Request, context: { params: Promise<{ id: string; runId: string }> }) {
  const { id, runId } = await context.params; const token = editTokenFromRequest(request);
  if (!token || !validHouseId(id) || !validHouseId(runId)) return unauthorized();
  try {
    const db = makeDatabase(databaseUrl());
    if (!(await db.houseSettingsForToken(id, token))) return unauthorized();
    const run = await db.runDetails(runId, id);
    if (!run) return Response.json({ error: "Run not found." }, { status: 404, headers: { "Cache-Control": "no-store" } });
    const base = paymentConfig().baseUrl;
    const { operatorId: _owner, ...snapshot } = run.house_snapshot as Record<string, unknown>;
    const purchases = run.purchases.map(p => ({ ...p, signal_url: typeof p.signal_hash === "string" ? `${base}/engine/v1/signal/${p.signal_hash}` : null }));
    return Response.json({ ...run, house_snapshot: snapshot, purchases }, { headers: { "Cache-Control": "no-store" } });
  } catch { return Response.json({ error: "Run details are unavailable." }, { status: 503 }); }
}
