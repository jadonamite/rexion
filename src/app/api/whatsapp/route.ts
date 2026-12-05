import { databaseUrl, whatsappAppSecret, whatsappVerifyToken } from "../../../config";
import { inboundMessages, signatureValid, tokenMatches } from "../../../core/whatsapp";
import { makeDatabase } from "../../../db/queries";
import { handleInbound } from "../../../server/whatsapp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Meta's webhook handshake: echo the challenge when the verify token matches.
export function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const expected = whatsappVerifyToken();
  if (!expected) return new Response("Not configured", { status: 503 });
  if (q.get("hub.mode") === "subscribe" && tokenMatches(q.get("hub.verify_token"), expected)) {
    return new Response(q.get("hub.challenge") ?? "", { status: 200, headers: { "content-type": "text/plain", "Cache-Control": "no-store" } });
  }
  return new Response("Forbidden", { status: 403 });
}

// Deliveries are signed with the app secret; anything unsigned or wrongly signed is dropped before it is read.
export async function POST(request: Request) {
  const secret = whatsappAppSecret();
  if (!secret) return new Response("Not configured", { status: 503 });
  const raw = await request.text();
  if (raw.length > 200_000 || !signatureValid(raw, request.headers.get("x-hub-signature-256"), secret)) return new Response("Unauthorized", { status: 401 });
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return new Response("Bad request", { status: 400 }); }
  // TEMP diagnostic: delivery status and Meta's error, no numbers or text.
  for (const e of (body as any)?.entry ?? []) for (const c of e?.changes ?? []) {
    for (const s of c?.value?.statuses ?? []) console.log("wa-status", JSON.stringify({ status: s.status, errors: s.errors, pricing: s.pricing?.category }));
    if (c?.value?.messages?.length) console.log("wa-inbound", c.value.messages.length);
  }
  try {
    await handleInbound(makeDatabase(databaseUrl()), inboundMessages(body));
  } catch {
    // A 5xx makes Meta retry, which is safe: STOP can be applied twice.
    return new Response("Try again", { status: 500 });
  }
  return new Response("ok", { status: 200 });
}
