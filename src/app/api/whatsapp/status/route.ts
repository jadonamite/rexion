import { whatsappConfig } from "../../../../config";

export const dynamic = "force-dynamic";
// 200 when WhatsApp sending is set up, 404 when it is off, so the sign-up form stays hidden.
export function GET() {
  return whatsappConfig() ? Response.json({ on: true }, { headers: { "Cache-Control": "no-store" } }) : Response.json({ error: "Off" }, { status: 404, headers: { "Cache-Control": "no-store" } });
}
