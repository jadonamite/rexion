// Shared by the farmer and worker sign-up routes: save the number as pending and hand back the confirmation link.
import { whatsappConfig, whatsappDisplayNumber } from "../config";
import { confirmLink, newCode } from "../core/whatsapp";
import type { makeDatabase } from "../db/queries";

type Db = ReturnType<typeof makeDatabase>;
const headers = { "Cache-Control": "no-store" };
const no = (status: number, error: string) => Response.json({ error }, { status, headers });

export async function signUp(db: Db, houseId: string, role: "farmer" | "worker", phone: string): Promise<Response> {
  const business = whatsappDisplayNumber();
  if (!whatsappConfig() || !business) return no(503, "WhatsApp is not available yet.");
  const r = await db.saveWhatsApp(houseId, role, phone, newCode());
  if (r.status === "confirmed") return Response.json({ state: "confirmed" }, { headers });
  if (r.status === "full") return no(409, "This house already has the most numbers it can have.");
  if (r.status === "limited") return no(429, "Too many codes asked for. Try again in an hour.");
  return Response.json({ state: "pending", code: r.code, expiresAt: r.expiresAt.toISOString(), link: confirmLink(business, r.code) }, { headers });
}
