import { databaseUrl } from "../../../../../config";
import { readSubscription } from "../../../../../core/push";
import { makeDatabase } from "../../../../../db/queries";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };
const no = (status: number, error: string) => Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

// The farmer's phone, with the house key: POST saves it for the evening message, DELETE removes it.
async function handle(request: Request, context: Context, on: boolean) {
  const { id } = await context.params;
  const token = request.headers.get("authorization")?.match(/^Bearer ([a-f0-9]{48,128})$/i)?.[1];
  if (!token || !/^[a-f0-9-]{36}$/i.test(id)) return no(401, "Unauthorized");
  const sub = readSubscription(await request.json().catch(() => null));
  if (!sub) return no(400, "That phone could not be set up for messages.");
  try {
    const db = makeDatabase(databaseUrl());
    if (!(await db.houseForToken(id, token))) return no(401, "Unauthorized");
    if (on) await db.savePush(id, "farmer", sub); else await db.deletePush(id, "farmer", sub.endpoint);
    return Response.json({ on }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return no(503, "Could not save. Try again.");
  }
}
export const POST = (r: Request, c: Context) => handle(r, c, true);
export const DELETE = (r: Request, c: Context) => handle(r, c, false);
