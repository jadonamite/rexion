// Submits scripts/whatsapp/rexion_evening_card.json to Meta for approval.
// Usage: node --env-file=.env.local --import tsx scripts/whatsapp/submit-template.ts
import { readFileSync } from "node:fs";
import { join } from "node:path";

const waba = process.env.WHATSAPP_WABA_ID;
const token = process.env.WHATSAPP_TOKEN;
if (!waba || !token) { console.error("Set WHATSAPP_WABA_ID and WHATSAPP_TOKEN first."); process.exit(1); }
const version = process.env.WHATSAPP_API_VERSION || "v23.0";
const body = readFileSync(join(import.meta.dirname, "rexion_evening_card.json"), "utf8");
const res = await fetch(`https://graph.facebook.com/${version}/${waba}/message_templates`, {
  method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body,
});
const json = await res.json().catch(() => ({}));
console.log(res.status, JSON.stringify(json));
process.exit(res.ok ? 0 : 1);
