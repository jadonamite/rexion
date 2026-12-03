// WhatsApp message content, phone number rules and webhook parsing. No network and no database here.
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import type { Conditions, Result } from "./decide";

export type WhatsAppRole = "farmer" | "worker";

export { CONSENT_TEXT } from "./whatsappConsent";

// Nigerian mobile numbers: 0803 123 4567, 2348031234567 and +234 803 123 4567 all become +2348031234567.
export function normalizeNigerianPhone(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 30) return null;
  if (!/^[+\d\s()-]+$/.test(raw)) return null;
  let d = raw.replace(/\D/g, "");
  if (d.startsWith("234")) d = d.slice(3);
  else if (d.startsWith("0")) d = d.slice(1);
  else if (raw.trim().startsWith("+")) return null;
  return /^[789][01]\d{8}$/.test(d) ? `+234${d}` : null;
}

// The Cloud API addresses a recipient by digits only.
export const waId = (e164: string) => e164.replace(/^\+/, "");
export const fromWaId = (id: string) => `+${id.replace(/\D/g, "")}`;
export const maskPhone = (e164: string) => `${e164.slice(0, 7)}***${e164.slice(-2)}`;

// "A hot day", "rain", "a cold night" and combinations, from the same conditions that drive the phone messages.
export function whatIsComing(p: { result: Result; showTasks: boolean; conditions?: Conditions }): string | null {
  const parts: string[] = [];
  if (p.showTasks) parts.push(p.result === "check_disagree" ? "a possibly hot day" : "a hot day");
  if (p.conditions?.rain) parts.push("rain");
  if (p.conditions?.cold) parts.push("a cold night");
  return parts.length ? parts.join(" and ") : null;
}

export type TemplateInput = { to: string; template: string; farm: string; coming: string; link: string };
// Template variables may not hold line breaks or long runs of spaces.
const variable = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 120);

// The body of a send request. hello_world is Meta's test template, which takes no variables.
export function templatePayload(p: TemplateInput) {
  const base = { messaging_product: "whatsapp", recipient_type: "individual", to: waId(p.to), type: "template" };
  if (p.template === "hello_world") return { ...base, template: { name: "hello_world", language: { code: "en_US" } } };
  return {
    ...base,
    template: {
      name: p.template, language: { code: "en" },
      components: [{ type: "body", parameters: [p.farm, p.coming, p.link].map(text => ({ type: "text", text: variable(text) })) }],
    },
  };
}
export const textPayload = (to: string, body: string) => ({ messaging_product: "whatsapp", recipient_type: "individual", to: waId(to), type: "text", text: { body } });

// The webhook signature is "sha256=" plus the HMAC-SHA256 of the raw body, keyed with the app secret.
export function signatureValid(rawBody: string, header: string | null, appSecret: string): boolean {
  const m = header?.match(/^sha256=([0-9a-f]{64})$/i);
  if (!m) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody).digest();
  return timingSafeEqual(expected, Buffer.from(m[1], "hex"));
}
export function tokenMatches(given: string | null, expected: string): boolean {
  if (given === null) return false;
  const a = createHmac("sha256", "rexion").update(given).digest();
  const b = createHmac("sha256", "rexion").update(expected).digest();
  return timingSafeEqual(a, b);
}

export type Inbound = { from: string; text: string };
// Text and quick-reply messages out of a webhook delivery. Everything else is ignored.
export function inboundMessages(body: unknown): Inbound[] {
  const out: Inbound[] = [];
  const entries = (body as { entry?: unknown })?.entry;
  if (!Array.isArray(entries)) return out;
  for (const e of entries) for (const c of (e as { changes?: unknown[] })?.changes ?? []) {
    const messages = (c as { value?: { messages?: unknown[] } })?.value?.messages;
    if (!Array.isArray(messages)) continue;
    for (const m of messages as Array<{ from?: unknown; type?: unknown; text?: { body?: unknown }; button?: { text?: unknown } }>) {
      if (typeof m?.from !== "string" || !/^\d{6,15}$/.test(m.from)) continue;
      const text = m.type === "text" ? m.text?.body : m.type === "button" ? m.button?.text : null;
      if (typeof text === "string") out.push({ from: fromWaId(m.from), text: text.slice(0, 200) });
    }
  }
  return out;
}

export type Command = { kind: "stop" } | { kind: "confirm"; code: string } | { kind: "other" };
export function readCommand(text: string): Command {
  if (/^\s*(stop|stop all|unsubscribe|end|cancel)\s*[.!]?\s*$/i.test(text)) return { kind: "stop" };
  const code = text.match(/^\s*rexion\s+(\d{6})\s*$/i)?.[1];
  return code ? { kind: "confirm", code } : { kind: "other" };
}

// A fresh six-digit code, with leading zeros kept.
export const newCode = () => randomInt(0, 1_000_000).toString().padStart(6, "0");
// The link that opens WhatsApp with the confirmation message ready to send.
export const confirmLink = (businessNumber: string, code: string) => `https://wa.me/${businessNumber}?text=REXION%20${code}`;
export const confirmedReply = (farm: string) => `You'll get Rexion's evening job card for ${farm} here. Reply STOP to stop.`;
export const STOPPED_REPLY = "You will not get Rexion messages on WhatsApp any more. You can turn them on again on your job card or house page.";

// A sign-up request body: a Nigerian number and an explicit yes to the consent text.
export function readOptIn(raw: unknown): { phone: string } | { error: string } {
  const b = raw as { phone?: unknown; consent?: unknown } | null;
  if (!b || b.consent !== true) return { error: "Tick the box to agree to the messages." };
  const phone = normalizeNigerianPhone(b.phone);
  return phone ? { phone } : { error: "Enter a Nigerian WhatsApp number, like 0803 123 4567." };
}
