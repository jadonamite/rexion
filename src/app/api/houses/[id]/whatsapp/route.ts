import { databaseUrl } from "../../../../../config";
import { maskPhone, normalizeNigerianPhone, readOptIn } from "../../../../../core/whatsapp";
import { makeDatabase } from "../../../../../db/queries";
import { signUp } from "../../../../../server/whatsappSignup";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };
const no = (status: number, error: string) => Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
const headers = { "Cache-Control": "no-store" };

async function authorized(request: Request, context: Context) {
  const { id } = await context.params;
  const token = request.headers.get("authorization")?.match(/^Bearer ([a-f0-9]{48,128})$/i)?.[1];
  if (!token || !/^[a-f0-9-]{36}$/i.test(id)) return null;
  const db = makeDatabase(databaseUrl());
  return (await db.houseForToken(id, token)) ? { db, id } : null;
}

// The farmer's own number, with the house key. GET lists confirmed numbers (hidden in the middle), or with ?phone= gives one number's state.
export async function GET(request: Request, context: Context) {
  try {
    const a = await authorized(request, context);
    if (!a) return no(401, "Unauthorized");
    const asked = new URL(request.url).searchParams.get("phone");
    if (asked !== null) { const phone = normalizeNigerianPhone(asked); return phone ? Response.json({ state: await a.db.whatsappState(a.id, phone) }, { headers }) : no(400, "Enter the number to check."); }
    return Response.json({ numbers: (await a.db.whatsappList(a.id)).map(n => ({ role: n.role, phone: maskPhone(n.phone) })) }, { headers });
  } catch { return no(503, "Could not load. Try again."); }
}
export async function POST(request: Request, context: Context) {
  const body = await request.json().catch(() => null);
  const opt = readOptIn(body);
  if ("error" in opt) return no(400, opt.error);
  try {
    const a = await authorized(request, context);
    if (!a) return no(401, "Unauthorized");
    return await signUp(a.db, a.id, "farmer", opt.phone);
  } catch { return no(503, "Could not save. Try again."); }
}
export async function DELETE(request: Request, context: Context) {
  const phone = normalizeNigerianPhone(((await request.json().catch(() => null)) as { phone?: unknown } | null)?.phone);
  if (!phone) return no(400, "Enter the number to stop.");
  try {
    const a = await authorized(request, context);
    if (!a) return no(401, "Unauthorized");
    await a.db.removeWhatsApp(a.id, phone);
    return Response.json({ state: "stopped" }, { headers });
  } catch { return no(503, "Could not save. Try again."); }
}
