import { databaseUrl } from "../../../../../config";
import { readSubscription } from "../../../../../core/push";
import { makeDatabase } from "../../../../../db/queries";

export const runtime = "nodejs";
type Context = { params: Promise<{ token: string }> };
const no = (status: number, error: string) => Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

// A worker's phone, with the card link: told whenever a new card with jobs is made for that house.
async function handle(request: Request, context: Context, on: boolean) {
  const { token } = await context.params;
  if (!/^[a-f0-9]{48}$/.test(token)) return no(404, "Not found");
  const sub = readSubscription(await request.json().catch(() => null));
  if (!sub) return no(400, "That phone could not be set up for messages.");
  try {
    const db = makeDatabase(databaseUrl());
    const houseId = await db.houseIdForCard(token);
    if (!houseId) return no(404, "Not found");
    if (on) await db.savePush(houseId, "worker", sub); else await db.deletePush(houseId, "worker", sub.endpoint);
    return Response.json({ on }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return no(503, "Could not save. Try again.");
  }
}
export const POST = (r: Request, c: Context) => handle(r, c, true);
export const DELETE = (r: Request, c: Context) => handle(r, c, false);
