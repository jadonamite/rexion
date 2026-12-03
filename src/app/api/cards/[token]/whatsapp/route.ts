import { databaseUrl } from "../../../../../config";
import { maskPhone, normalizeNigerianPhone, readOptIn } from "../../../../../core/whatsapp";
import { makeDatabase } from "../../../../../db/queries";

export const runtime = "nodejs";
type Context = { params: Promise<{ token: string }> };
const no = (status: number, error: string) => Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
const headers = { "Cache-Control": "no-store" };

// A worker's own number, with the card link: they get the next cards for that house on WhatsApp.
export async function POST(request: Request, context: Context) {
  const { token } = await context.params;
  if (!/^[a-f0-9]{48}$/.test(token)) return no(404, "Not found");
  const opt = readOptIn(await request.json().catch(() => null));
  if ("error" in opt) return no(400, opt.error);
  try {
    const db = makeDatabase(databaseUrl());
    const houseId = await db.houseIdForCard(token);
    if (!houseId) return no(404, "Not found");
    if ((await db.saveWhatsApp(houseId, "worker", opt.phone)) === "full") return no(409, "This house already has the most numbers it can have.");
    return Response.json({ on: true, phone: maskPhone(opt.phone) }, { headers });
  } catch { return no(503, "Could not save. Try again."); }
}
export async function DELETE(request: Request, context: Context) {
  const { token } = await context.params;
  if (!/^[a-f0-9]{48}$/.test(token)) return no(404, "Not found");
  const phone = normalizeNigerianPhone(((await request.json().catch(() => null)) as { phone?: unknown } | null)?.phone);
  if (!phone) return no(400, "Enter the number to stop.");
  try {
    const db = makeDatabase(databaseUrl());
    const houseId = await db.houseIdForCard(token);
    if (!houseId) return no(404, "Not found");
    await db.removeWhatsApp(houseId, phone);
    return Response.json({ on: false }, { headers });
  } catch { return no(503, "Could not save. Try again."); }
}
