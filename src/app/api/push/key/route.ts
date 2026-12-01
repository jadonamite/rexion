import { vapidKeys } from "../../../../config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// The public key a browser needs to subscribe. 404 when notifications are switched off.
export function GET() {
  const keys = vapidKeys();
  return keys ? Response.json({ key: keys.publicKey }, { headers: { "Cache-Control": "public, max-age=3600" } }) : Response.json({ error: "Off" }, { status: 404 });
}
